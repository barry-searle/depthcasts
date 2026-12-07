import { TranscriptSegment } from "./types";
import { parseTimestampToMs } from "./time";
import { detectAndParseTranscript } from "./transcript-parser";

const HAPPYSCRIBE_API_BASE = "https://www.happyscribe.com/api/v1";

export function slugifyForHappyScribe(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<\/?[^>]+(>|$)/g, " "));
}

/**
 * Parses timestamped transcript segments from a Happy Scribe public podcast page HTML.
 * Supports Happy Scribe's paragraph markup (speaker + [HH:MM:SS] or MM:SS timestamps)
 * as well as JSON-LD / embedded transcript blocks.
 */
export function parseHappyScribePublicHtml(html: string): TranscriptSegment[] {
  const segments: TranscriptSegment[] = [];

  // Pattern 1: Happy Scribe public transcript paragraph blocks with timestamps like 00:01:23 or 01:23
  // Typical Happy Scribe markup wraps each paragraph in <div class="hsp-paragraph ..."> or <p> with
  // a speaker/time header and body text.
  const blockRegex =
    /<(?:div|article|section)[^>]*class="[^"]*(?:hsp-paragraph|transcript-paragraph|transcription-paragraph)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|article|section)>/gi;

  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(html)) !== null) {
    const block = match[1];
    const timeMatch = block.match(/\b(\d{1,2}:\d{2}(?::\d{2})?)\b/);
    if (!timeMatch) continue;

    const startMs = parseTimestampToMs(timeMatch[1]);
    const speakerMatch = block.match(
      /class="[^"]*(?:speaker|hsp-speaker)[^"]*"[^>]*>([\s\S]*?)<\//i
    );
    const speaker = speakerMatch ? stripTags(speakerMatch[1]) : undefined;

    const textWithoutTime = stripTags(block)
      .replace(timeMatch[1], "")
      .replace(speaker || "", "")
      .replace(/^[:\-\s]+/, "")
      .trim();

    if (textWithoutTime.length > 2) {
      segments.push({
        startMs,
        endMs: startMs + 10_000,
        ...(speaker ? { speaker } : {}),
        text: textWithoutTime,
      });
    }
  }

  // Pattern 2: Fallback scan for `[HH:MM:SS]` or `MM:SS` timestamped paragraphs in public pages
  if (segments.length === 0) {
    const pRegex = /<p[^>]*>([\s\S]*?)<\/p>/gi;
    while ((match = pRegex.exec(html)) !== null) {
      const plain = stripTags(match[1]);
      const tsMatch = plain.match(
        /^(?:([A-Za-z0-9 .'-]{1,32})\s+)?\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*[-:]?\s*(.+)$/
      );
      if (!tsMatch) continue;
      const speaker = tsMatch[1]?.trim() || undefined;
      const startMs = parseTimestampToMs(tsMatch[2]);
      const text = tsMatch[3].trim();
      if (text.length > 5) {
        segments.push({
          startMs,
          endMs: startMs + 10_000,
          ...(speaker ? { speaker } : {}),
          text,
        });
      }
    }
  }

  // Normalize endMs to next segment's startMs
  segments.sort((a, b) => a.startMs - b.startMs);
  for (let i = 0; i < segments.length - 1; i++) {
    segments[i].endMs = Math.max(segments[i].startMs + 1000, segments[i + 1].startMs);
  }

  return segments;
}

/**
 * Tier 2a: Check Happy Scribe's public podcast transcript directory (no API key required).
 */
export async function tryFetchHappyScribePublicTranscript(
  podcastTitle?: string,
  episodeTitle?: string
): Promise<{ publicUrl: string; segments: TranscriptSegment[] } | null> {
  if (!podcastTitle || !episodeTitle) return null;

  const podcastSlug = slugifyForHappyScribe(podcastTitle);
  const episodeSlug = slugifyForHappyScribe(episodeTitle);
  if (!podcastSlug || !episodeSlug) return null;

  const publicUrl = `https://www.happyscribe.com/public/${podcastSlug}/${episodeSlug}`;

  try {
    const res = await fetch(publicUrl, {
      headers: {
        "User-Agent": "Depthcasts/0.1 (+https://depthcasts.com)",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(8_000),
    });

    if (!res.ok) return null;

    const html = await res.text();
    const segments = parseHappyScribePublicHtml(html);
    if (segments.length === 0) return null;

    return { publicUrl, segments };
  } catch {
    return null;
  }
}

export interface HappyScribeSubmissionResult {
  transcriptionId: string;
  state: string;
}

/**
 * Tier 2b: Submit audioUrl to Happy Scribe REST API when HAPPYSCRIBE_API_KEY is configured.
 */
export async function submitHappyScribeApiTranscription(params: {
  audioUrl: string;
  title: string;
  language?: string;
}): Promise<HappyScribeSubmissionResult | null> {
  const apiKey = process.env.HAPPYSCRIBE_API_KEY?.trim();
  if (!apiKey || !params.audioUrl) return null;

  const organizationId = process.env.HAPPYSCRIBE_ORGANIZATION_ID?.trim();
  const payload: Record<string, unknown> = {
    transcription: {
      name: params.title,
      language: params.language || "en-US",
      tmp_url: params.audioUrl,
      ...(organizationId ? { organization_id: organizationId } : {}),
    },
  };

  const res = await fetch(`${HAPPYSCRIBE_API_BASE}/transcriptions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Happy Scribe API error (HTTP ${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as { id?: string; state?: string };
  if (!data.id) {
    throw new Error("Happy Scribe API did not return a transcription id.");
  }

  return {
    transcriptionId: data.id,
    state: data.state || "initial",
  };
}

/**
 * Polls a Happy Scribe API transcription and exports VTT/JSON into TranscriptSegment[] once complete.
 */
export async function pollHappyScribeTranscription(transcriptionId: string): Promise<{
  state: string;
  ready: boolean;
  segments?: TranscriptSegment[];
}> {
  const apiKey = process.env.HAPPYSCRIBE_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("HAPPYSCRIBE_API_KEY is not configured.");
  }

  const statusRes = await fetch(`${HAPPYSCRIBE_API_BASE}/transcriptions/${transcriptionId}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(10_000),
  });

  if (!statusRes.ok) {
    throw new Error(`Happy Scribe status check failed (HTTP ${statusRes.status}).`);
  }

  const statusData = (await statusRes.json()) as { state?: string };
  const state = statusData.state || "processing";

  if (state !== "automatic_done" && state !== "done") {
    return { state, ready: false };
  }

  // Request a VTT export from Happy Scribe
  const exportRes = await fetch(`${HAPPYSCRIBE_API_BASE}/exports`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      export: {
        format: "vtt",
        transcription_ids: [transcriptionId],
        show_speakers: true,
        show_timestamps: true,
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!exportRes.ok) {
    throw new Error(`Happy Scribe export request failed (HTTP ${exportRes.status}).`);
  }

  const exportData = (await exportRes.json()) as { id?: string; download_link?: string; state?: string };
  let downloadLink = exportData.download_link;

  // Brief poll if export link isn't immediately ready
  if (!downloadLink && exportData.id) {
    for (let attempt = 0; attempt < 4; attempt++) {
      await new Promise((r) => setTimeout(r, 1500));
      const checkRes = await fetch(`${HAPPYSCRIBE_API_BASE}/exports/${exportData.id}`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(8_000),
      });
      if (checkRes.ok) {
        const checked = (await checkRes.json()) as { download_link?: string };
        if (checked.download_link) {
          downloadLink = checked.download_link;
          break;
        }
      }
    }
  }

  if (!downloadLink) {
    return { state: "exporting", ready: false };
  }

  const vttRes = await fetch(downloadLink, { signal: AbortSignal.timeout(12_000) });
  if (!vttRes.ok) {
    throw new Error(`Failed to download Happy Scribe VTT export (HTTP ${vttRes.status}).`);
  }

  const rawVtt = await vttRes.text();
  const { segments } = detectAndParseTranscript(rawVtt, "happyscribe.vtt");

  return { state: "done", ready: true, segments };
}

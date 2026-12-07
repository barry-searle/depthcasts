import { TranscriptSegment } from "./types";
import { parseTimestampToMs } from "./time";

function stripHtmlTags(input: string): string {
  return input
    .replace(/<v\s+([^>]+)>/gi, "$1: ")
    .replace(/<\/?[^>]+(>|$)/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractSpeakerAndText(rawText: string): { speaker?: string; text: string } {
  // Handle WebVTT <v Speaker Name>Text
  const vttVoice = rawText.match(/^<v\s+([^>]+)>([\s\S]*)$/i);
  if (vttVoice) {
    return {
      speaker: vttVoice[1].trim(),
      text: stripHtmlTags(vttVoice[2]),
    };
  }

  const cleaned = stripHtmlTags(rawText);
  // Handle "Speaker Name: Utterance"
  const colonMatch = cleaned.match(/^([A-Z][A-Za-z0-9 .'-]{1,32}):\s+(.+)$/);
  if (colonMatch) {
    return {
      speaker: colonMatch[1].trim(),
      text: colonMatch[2].trim(),
    };
  }

  return { text: cleaned };
}

export function parseVttOrSrt(raw: string): TranscriptSegment[] {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = normalized.split(/\n{2,}/);
  const segments: TranscriptSegment[] = [];

  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) continue;
    if (lines[0].startsWith("WEBVTT") || lines[0].startsWith("NOTE") || lines[0].startsWith("STYLE")) {
      continue;
    }

    const timingIdx = lines.findIndex((l) => l.includes("-->"));
    if (timingIdx === -1) continue;

    const timingLine = lines[timingIdx];
    const [startRaw, endRest] = timingLine.split("-->");
    if (!startRaw || !endRest) continue;

    const endRaw = endRest.trim().split(/\s+/)[0];
    const startMs = parseTimestampToMs(startRaw);
    const endMs = Math.max(startMs + 500, parseTimestampToMs(endRaw));

    const textLines = lines.slice(timingIdx + 1);
    if (textLines.length === 0) continue;

    const { speaker, text } = extractSpeakerAndText(textLines.join(" "));
    if (!text) continue;

    segments.push({
      startMs,
      endMs,
      ...(speaker ? { speaker } : {}),
      text,
    });
  }

  return segments.sort((a, b) => a.startMs - b.startMs);
}

interface RawJsonSegment {
  startTime?: number | string;
  endTime?: number | string;
  start?: number | string;
  end?: number | string;
  startMs?: number;
  endMs?: number;
  speaker?: string;
  body?: string;
  text?: string;
}

function toMsFlexible(val: number | string | undefined, isAlreadyMs: boolean): number {
  if (val === undefined || val === null) return 0;
  if (typeof val === "number") {
    return isAlreadyMs ? Math.round(val) : Math.round(val * 1000);
  }
  if (val.includes(":")) {
    return parseTimestampToMs(val);
  }
  const num = Number(val);
  if (Number.isNaN(num)) return 0;
  return isAlreadyMs ? Math.round(num) : Math.round(num * 1000);
}

/**
 * Supports Podcasting 2.0 JSON transcript format ({ segments: [{ startTime, endTime, speaker, body }] })
 * as well as generic JSON arrays of segments.
 */
export function parseJsonTranscript(raw: string): TranscriptSegment[] {
  const parsed = JSON.parse(raw) as
    | RawJsonSegment[]
    | { segments?: RawJsonSegment[]; items?: RawJsonSegment[]; transcript?: RawJsonSegment[] };

  const list: RawJsonSegment[] = Array.isArray(parsed)
    ? parsed
    : parsed.segments || parsed.items || parsed.transcript || [];

  const segments: TranscriptSegment[] = [];
  for (const item of list) {
    const text = stripHtmlTags(String(item.body ?? item.text ?? ""));
    if (!text) continue;

    const hasMs = typeof item.startMs === "number";
    const startMs = hasMs
      ? Math.round(item.startMs!)
      : toMsFlexible(item.startTime ?? item.start, false);

    const endMs =
      typeof item.endMs === "number"
        ? Math.round(item.endMs)
        : item.endTime !== undefined || item.end !== undefined
          ? toMsFlexible(item.endTime ?? item.end, false)
          : startMs + 4000;

    segments.push({
      startMs,
      endMs: Math.max(startMs + 500, endMs),
      ...(item.speaker ? { speaker: String(item.speaker).trim() } : {}),
      text,
    });
  }

  return segments.sort((a, b) => a.startMs - b.startMs);
}

export function detectAndParseTranscript(
  raw: string,
  urlOrMime?: string
): { source: "vtt" | "srt" | "json"; segments: TranscriptSegment[] } {
  const hint = (urlOrMime || "").toLowerCase();
  const trimmed = raw.trim();

  if (hint.includes("json") || trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return { source: "json", segments: parseJsonTranscript(trimmed) };
  }

  if (hint.includes("srt") || (!trimmed.startsWith("WEBVTT") && /^\d+\s*\n\d{2}:\d{2}:\d{2},\d{3}/.test(trimmed))) {
    return { source: "srt", segments: parseVttOrSrt(trimmed) };
  }

  return { source: "vtt", segments: parseVttOrSrt(trimmed) };
}

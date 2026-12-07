import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { episodeStore } from "@/lib/store";
import { lookupEpisodeInCloud } from "@/lib/cloud-transcript-store";
import { formatTimeMs } from "@/lib/time";
import { TranscriptSegment } from "@/lib/types";

export interface InsightHighlight {
  index: number;
  reason: string;
}

const CHUNK_SIZE = 80;

async function findInsightsWithGemini(
  ai: GoogleGenAI,
  modelName: string,
  podcastTitle: string,
  episodeTitle: string,
  segments: TranscriptSegment[],
  offset: number
): Promise<InsightHighlight[]> {
  const numberedLines = segments
    .map((seg, i) => {
      const idx = offset + i;
      const speaker = seg.speaker ? `${seg.speaker}: ` : "";
      return `[${idx}] (${formatTimeMs(seg.startMs)}) ${speaker}${seg.text}`;
    })
    .join("\n");

  const prompt = `You are a sharp podcast editor picking the most insightful, surprising, or intellectually compelling moments in a transcript.

Podcast: ${podcastTitle}
Episode: ${episodeTitle}

Rules:
1. Pick ONLY the standout, genuinely insightful, counterintuitive, or memorable segments (roughly 15-30% of segments, or 2-5 segments for short transcripts).
2. Return strict JSON:
{
  "highlights": [
    { "index": <number>, "reason": "<short 5-12 word reason why this moment is insightful>" }
  ]
}

Transcript segments:
${numberedLines}`;

  const response = await ai.models.generateContent({
    model: modelName,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.2,
    },
  });

  const raw = response.text?.trim() || "{}";
  try {
    const parsed = JSON.parse(raw) as { highlights?: InsightHighlight[] };
    return (parsed.highlights || []).filter(
      (h) => typeof h.index === "number" && typeof h.reason === "string"
    );
  } catch {
    return [];
  }
}

function localFallbackInsights(segments: TranscriptSegment[]): InsightHighlight[] {
  const keywords = ["because", "actually", "history", "studies", "evidence", "moat", "curve", "equivalent", "bargain", "data"];
  const picked: InsightHighlight[] = [];
  segments.forEach((seg, idx) => {
    const lower = seg.text.toLowerCase();
    if (keywords.some((k) => lower.includes(k)) && picked.length < Math.max(2, Math.ceil(segments.length * 0.3))) {
      picked.push({ index: idx, reason: "Key analytical insight from the conversation" });
    }
  });
  return picked;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { episodeId?: string };
    const episodeId = body.episodeId?.trim();
    if (!episodeId) {
      return NextResponse.json({ error: "`episodeId` is required." }, { status: 400 });
    }

    let episode = await episodeStore.getById(episodeId);
    if (!episode) {
      return NextResponse.json({ error: `Episode "${episodeId}" not found.` }, { status: 404 });
    }

    if (episode.segments.length === 0) {
      const cloudHit = await lookupEpisodeInCloud(episode.podcastTitle, episode.title);
      if (cloudHit && cloudHit.segments.length > 0) {
        episode = {
          ...episode,
          transcriptStatus: "ready",
          transcriptSource: "firestore_gcs",
          titleHash: cloudHit.metadata.titleHash,
          gcsTranscriptUri: cloudHit.metadata.gcsUri,
          segments: cloudHit.segments,
        };
        await episodeStore.save(episode);
      }
    }

    if (episode.segments.length === 0) {
      return NextResponse.json(
        { error: "Transcribe this episode first to generate highlights." },
        { status: 422 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

    if (!apiKey) {
      const highlights = localFallbackInsights(episode.segments);
      return NextResponse.json({
        episodeId: episode.id,
        mode: "demo",
        highlights,
      });
    }

    const ai = new GoogleGenAI({ apiKey });
    const chunks: Array<{ offset: number; slice: TranscriptSegment[] }> = [];
    for (let i = 0; i < episode.segments.length; i += CHUNK_SIZE) {
      chunks.push({ offset: i, slice: episode.segments.slice(i, i + CHUNK_SIZE) });
    }

    const allHighlights: InsightHighlight[] = [];
    for (let i = 0; i < chunks.length; i += 3) {
      const batch = chunks.slice(i, i + 3);
      const results = await Promise.all(
        batch.map((c) =>
          findInsightsWithGemini(
            ai,
            modelName,
            episode!.podcastTitle,
            episode!.title,
            c.slice,
            c.offset
          )
        )
      );
      for (const list of results) {
        allHighlights.push(...list);
      }
    }

    const byIndex = new Map<number, InsightHighlight>();
    for (const h of allHighlights) {
      if (h.index >= 0 && h.index < episode.segments.length) {
        byIndex.set(h.index, h);
      }
    }

    return NextResponse.json({
      episodeId: episode.id,
      mode: "gemini",
      model: modelName,
      highlights: Array.from(byIndex.values()).sort((a, b) => a.index - b.index),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate highlights.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { episodeStore } from "@/lib/store";
import { lookupEpisodeInCloud } from "@/lib/cloud-transcript-store";
import { formatTimeMs } from "@/lib/time";
import { TranscriptSegment } from "@/lib/types";

export interface SentimentMatch {
  index: number;
  sentiment: "positive" | "negative";
  reason?: string;
}

interface BatchResult {
  summary?: string;
  matches?: SentimentMatch[];
}

const CHUNK_SIZE = 80;

async function analyzeBatchWithGemini(
  ai: GoogleGenAI,
  modelName: string,
  subject: string,
  podcastTitle: string,
  episodeTitle: string,
  segments: TranscriptSegment[],
  offset: number
): Promise<BatchResult> {
  const numberedLines = segments
    .map((seg, i) => {
      const idx = offset + i;
      const speaker = seg.speaker ? `${seg.speaker}: ` : "";
      return `[${idx}] (${formatTimeMs(seg.startMs)}) ${speaker}${seg.text}`;
    })
    .join("\n");

  const prompt = `You are a precise sentiment analyst for podcast transcripts.
Analyze how the speakers' statements relate to the target subject: "${subject}".

Podcast: ${podcastTitle}
Episode: ${episodeTitle}

Rules:
1. For each numbered transcript segment below, determine whether it expresses a POSITIVE or NEGATIVE sentiment specifically toward "${subject}" (including direct references, clear synonyms, or practices/policies clearly representing "${subject}").
2. If a segment is unrelated, neutral, or merely mentions the topic without positive/negative stance, DO NOT include it in "matches".
3. Return strict JSON with this schema:
{
  "summary": "1-2 concise sentences summarizing the episode's sentiment toward ${subject} in this section.",
  "matches": [
    { "index": <number>, "sentiment": "positive" | "negative", "reason": "<short 5-12 word reason>" }
  ]
}

Transcript segments:
${numberedLines}`;

  const response = await ai.models.generateContent({
    model: modelName,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.1,
    },
  });

  const raw = response.text?.trim() || "{}";
  try {
    const parsed = JSON.parse(raw) as BatchResult;
    const validMatches = (parsed.matches || []).filter(
      (m) =>
        typeof m.index === "number" &&
        (m.sentiment === "positive" || m.sentiment === "negative")
    );
    return {
      summary: typeof parsed.summary === "string" ? parsed.summary : undefined,
      matches: validMatches,
    };
  } catch {
    return { matches: [] };
  }
}

function localFallbackSentiment(
  subject: string,
  segments: TranscriptSegment[]
): { summary: string; matches: SentimentMatch[] } {
  const terms = subject.toLowerCase().split(/\s+/).filter(Boolean);
  const posWords = ["good", "great", "humane", "better", "love", "strong", "works", "benefit", "progress", "cage-free", "improve"];
  const negWords = ["bad", "wrong", "cruel", "cruelty", "worse", "fail", "trap", "harm", "unacceptable", "problem", "broken", "factory"];

  const matches: SentimentMatch[] = [];
  segments.forEach((seg, idx) => {
    const lower = seg.text.toLowerCase();
    if (!terms.some((t) => lower.includes(t))) return;
    const posScore = posWords.filter((w) => lower.includes(w)).length;
    const negScore = negWords.filter((w) => lower.includes(w)).length;
    if (posScore > negScore) {
      matches.push({ index: idx, sentiment: "positive", reason: "Favorable framing toward subject" });
    } else if (negScore > posScore) {
      matches.push({ index: idx, sentiment: "negative", reason: "Critical framing toward subject" });
    }
  });

  return {
    summary: `Found ${matches.length} sentiment-bearing segments related to "${subject}" (local heuristic mode).`,
    matches,
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      episodeId?: string;
      subject?: string;
    };

    const episodeId = body.episodeId?.trim();
    const subject = body.subject?.trim();

    if (!episodeId || !subject) {
      return NextResponse.json(
        { error: "Both `episodeId` and `subject` are required." },
        { status: 400 }
      );
    }

    let episode = await episodeStore.getById(episodeId);
    if (!episode) {
      return NextResponse.json({ error: `Episode "${episodeId}" not found.` }, { status: 404 });
    }

    // If local copy doesn't have segments yet, check Firestore+GCS cache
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
        { error: "This episode has not been transcribed yet. Transcribe it first to run sentiment analysis." },
        { status: 422 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

    if (!apiKey) {
      const fallback = localFallbackSentiment(subject, episode.segments);
      return NextResponse.json({
        episodeId: episode.id,
        subject,
        mode: "demo",
        summary: fallback.summary,
        matches: fallback.matches,
        totalSegments: episode.segments.length,
      });
    }

    const ai = new GoogleGenAI({ apiKey });
    const chunks: Array<{ offset: number; slice: TranscriptSegment[] }> = [];
    for (let i = 0; i < episode.segments.length; i += CHUNK_SIZE) {
      chunks.push({ offset: i, slice: episode.segments.slice(i, i + CHUNK_SIZE) });
    }

    // Run up to 3 chunks concurrently for fast analysis on long episodes
    const allMatches: SentimentMatch[] = [];
    const summaries: string[] = [];

    for (let i = 0; i < chunks.length; i += 3) {
      const batch = chunks.slice(i, i + 3);
      const results = await Promise.all(
        batch.map((c) =>
          analyzeBatchWithGemini(
            ai,
            modelName,
            subject,
            episode!.podcastTitle,
            episode!.title,
            c.slice,
            c.offset
          )
        )
      );
      for (const r of results) {
        if (r.summary) summaries.push(r.summary);
        if (r.matches) allMatches.push(...r.matches);
      }
    }

    // Deduplicate by index
    const byIndex = new Map<number, SentimentMatch>();
    for (const m of allMatches) {
      if (m.index >= 0 && m.index < episode.segments.length) {
        byIndex.set(m.index, m);
      }
    }

    const matches = Array.from(byIndex.values()).sort((a, b) => a.index - b.index);

    return NextResponse.json({
      episodeId: episode.id,
      subject,
      mode: "gemini",
      model: modelName,
      summary: summaries[0] || `Analyzed ${episode.segments.length} segments for "${subject}".`,
      matches,
      totalSegments: episode.segments.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sentiment analysis failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

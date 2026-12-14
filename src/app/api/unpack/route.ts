import { NextRequest } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { createBookmark } from "@/lib/bookmark-store";
import { episodeStore } from "@/lib/store";
import { resolveRequestUserEmail } from "@/lib/user-library";
import {
  buildDemoSparringResponse,
  extractLocalWindow,
  formatSegmentsForPrompt,
} from "@/lib/demo-llm";
import { formatTimeMs } from "@/lib/time";
import { ArgueMessage } from "@/lib/types";

interface ArgueRequestBody {
  episodeId?: string;
  currentTimestampMs?: number;
  userMessage?: string;
  history?: ArgueMessage[];
}

const SPARRING_SYSTEM_PROMPT = `You are Depthcasts, a sharp, analytical intellectual sparring partner embedded inside a podcast player.
The listener just tapped "Unpack" mid-episode to explore, interrogate, debate, steelman, or clarify what the host or guest just said.

Your rules:
1. Ground your response directly in what was just said around the listener's pause timestamp (the 90-second local window), while connecting it to earlier arguments or tensions across the full episode transcript.
2. Be incisive, concise, and intellectually honest—never sycophantic. Challenge weak reasoning, surface unstated assumptions, steelman opposing viewpoints when asked, and cite speakers and approximate timestamps (e.g. [0:49]) when helpful.
3. Keep responses scannable for a mobile listener (tight paragraphs or crisp bullet points, ~120-220 words unless they ask for a deep dive).
4. End with one sharp follow-up angle or question to keep the sparring lively.`;

function createSseStream(
  producer: (send: (event: Record<string, unknown>) => void) => Promise<void>
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };
      try {
        await producer(send);
        send({ done: true });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Streaming error";
        send({ error: message, done: true });
      } finally {
        controller.close();
      }
    },
  });
}

export async function POST(request: NextRequest) {
  let body: ArgueRequestBody;
  try {
    body = (await request.json()) as ArgueRequestBody;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON payload." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { episodeId, currentTimestampMs = 0, userMessage = "", history = [] } = body;

  if (!episodeId || !userMessage.trim()) {
    return new Response(
      JSON.stringify({ error: "Both `episodeId` and `userMessage` are required." }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const userEmail = await resolveRequestUserEmail(request);
  const episode = await episodeStore.getById(episodeId);
  if (!episode) {
    return new Response(JSON.stringify({ error: `Episode "${episodeId}" not found.` }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  const localWindow = extractLocalWindow(episode.segments, currentTimestampMs, 90_000);
  const activeSegment =
    episode.segments.find(
      (s) => currentTimestampMs >= s.startMs && currentTimestampMs < s.endMs
    ) ||
    localWindow[localWindow.length - 1] ||
    episode.segments[0];
  const fullTranscriptText =
    episode.segments.length > 0
      ? formatSegmentsForPrompt(episode.segments)
      : "(No transcript segments available for this episode yet.)";
  const localWindowText =
    localWindow.length > 0
      ? formatSegmentsForPrompt(localWindow)
      : "(No transcript segments in the 90-second window.)";

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

  // Structure static prefix (system prompt + full episode transcript) first to maximize
  // Gemini implicit prompt caching across turns in the same episode.
  const staticSystemInstruction = `${SPARRING_SYSTEM_PROMPT}

=== EPISODE METADATA ===
Podcast: ${episode.podcastTitle}
Episode: ${episode.title}

=== FULL EPISODE TRANSCRIPT ===
${fullTranscriptText}`;

  const stream = createSseStream(async (send) => {
    let fullResponseText = "";
    let usedModel = modelName;

    if (!apiKey) {
      // Local demo mode: stream realistic analytical response without requiring external API keys
      usedModel = "local-demo";
      send({ mode: "demo", model: usedModel });
      const fullText = buildDemoSparringResponse(episode, currentTimestampMs, userMessage);
      fullResponseText = fullText;
      const tokens = fullText.split(/(\s+)/);
      for (const token of tokens) {
        send({ delta: token });
        await new Promise((r) => setTimeout(r, 14));
      }
    } else {
      send({ mode: "gemini", model: modelName });
      const ai = new GoogleGenAI({ apiKey });

      const contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [];

      for (const msg of history.slice(-10)) {
        if (!msg?.content) continue;
        contents.push({
          role: msg.role === "assistant" ? "model" : "user",
          parts: [{ text: msg.content }],
        });
      }

      const currentTurnPrompt = `=== LISTENER PAUSE CONTEXT ===
Paused at: ${formatTimeMs(currentTimestampMs)} (${Math.round(currentTimestampMs)}ms)
Immediate 90-second preceding window:
${localWindowText}

=== LISTENER QUESTION ===
${userMessage.trim()}`;

      contents.push({
        role: "user",
        parts: [{ text: currentTurnPrompt }],
      });

      const responseStream = await ai.models.generateContentStream({
        model: modelName,
        contents,
        config: {
          systemInstruction: staticSystemInstruction,
          temperature: 0.7,
        },
      });

      for await (const chunk of responseStream) {
        const text = chunk.text;
        if (text) {
          fullResponseText += text;
          send({ delta: text });
        }
      }
    }

    // Automatically bookmark this Unpack location with the Question & Agent Response
    if (userEmail && fullResponseText.trim()) {
      try {
        const bookmark = await createBookmark({
          userEmail,
          episodeId: episode.id,
          podcastTitle: episode.podcastTitle,
          episodeTitle: episode.title,
          artworkUrl: episode.artworkUrl,
          timestampMs: currentTimestampMs,
          segmentText: activeSegment?.text,
          attribute: "Unpack",
          question: userMessage.trim(),
          response: fullResponseText.trim(),
          model: usedModel,
        });
        send({ bookmark });
      } catch (err) {
        console.warn("[unpack] Failed to auto-save Unpack bookmark:", err);
      }
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

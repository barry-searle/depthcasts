import { NextRequest, NextResponse } from "next/server";
import { episodeStore } from "@/lib/store";
import { pollHappyScribeTranscription } from "@/lib/happyscribe";

export async function GET(request: NextRequest) {
  try {
    const episodeId = request.nextUrl.searchParams.get("episodeId")?.trim();
    if (!episodeId) {
      return NextResponse.json({ error: "Missing `episodeId` query parameter." }, { status: 400 });
    }

    const episode = await episodeStore.getById(episodeId);
    if (!episode) {
      return NextResponse.json({ error: `Episode "${episodeId}" not found.` }, { status: 404 });
    }

    if (episode.transcriptStatus === "ready" && episode.segments.length > 0) {
      return NextResponse.json({ episode, ready: true, state: "done" });
    }

    if (!episode.happyScribeTranscriptionId) {
      return NextResponse.json(
        { error: "Episode does not have an active Happy Scribe transcription job." },
        { status: 400 }
      );
    }

    const result = await pollHappyScribeTranscription(episode.happyScribeTranscriptionId);

    if (result.ready && result.segments && result.segments.length > 0) {
      const updated = {
        ...episode,
        transcriptStatus: "ready" as const,
        transcriptSource: "happyscribe_api" as const,
        segments: result.segments,
      };
      await episodeStore.save(updated);
      return NextResponse.json({
        episode: updated,
        ready: true,
        state: result.state,
      });
    }

    return NextResponse.json({
      episode,
      ready: false,
      state: result.state,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to poll Happy Scribe status.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

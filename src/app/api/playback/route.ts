import { NextRequest, NextResponse } from "next/server";
import { getUserPlaybackState, updateUserPlaybackState } from "@/lib/playback-store";
import { resolveRequestUserEmail } from "@/lib/user-library";

export async function GET(request: NextRequest) {
  const email = await resolveRequestUserEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const state = await getUserPlaybackState(email);
  return NextResponse.json({ email, state });
}

export async function PUT(request: NextRequest) {
  const email = await resolveRequestUserEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      episodeId?: string;
      positionMs?: number;
      durationMs?: number;
      playbackRate?: number;
      lastEpisodeId?: string;
      nextUpOrder?: string[];
      nextUpItems?: Array<{
        id: string;
        guid?: string;
        title: string;
        podcastTitle: string;
        audioUrl: string;
        artworkUrl?: string;
        durationSec?: number;
        pubDate?: string;
      }>;
      addLibraryEpisodeId?: string;
      removeLibraryEpisodeId?: string;
      markPlayedEpisodeId?: string;
      completed?: boolean;
      addListeningSec?: number;
      sessionDate?: string;
      sessionEnded?: boolean;
      podcastTitle?: string;
      episodeTitle?: string;
      incrementUnpackCount?: boolean;
      transcriptAutoScroll?: boolean;
    };
    const state = await updateUserPlaybackState(email, body);
    return NextResponse.json({ email, state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to save playback state.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  // Support navigator.sendBeacon (which always sends POST) on page unload
  return PUT(request);
}

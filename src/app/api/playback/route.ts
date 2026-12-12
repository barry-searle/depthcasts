import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/admin-auth";
import { INITIAL_ADMIN_EMAIL } from "@/lib/admin-store";
import { getUserPlaybackState, updateUserPlaybackState } from "@/lib/playback-store";

async function resolveUserEmail(request: NextRequest): Promise<string | null> {
  const user = await requireUser(request);
  if (user?.email) return user.email;
  // Allow localhost dev without OAuth configured to still sync under the default admin account
  const host = request.headers.get("host") || "";
  if (!process.env.K_SERVICE && (host.startsWith("localhost") || host.startsWith("127.0.0.1"))) {
    return INITIAL_ADMIN_EMAIL;
  }
  return null;
}

export async function GET(request: NextRequest) {
  const email = await resolveUserEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const state = await getUserPlaybackState(email);
  return NextResponse.json({ email, state });
}

export async function PUT(request: NextRequest) {
  const email = await resolveUserEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      episodeId?: string;
      positionMs?: number;
      durationMs?: number;
      playbackRate?: number;
      completed?: boolean;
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

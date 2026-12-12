import { NextRequest, NextResponse } from "next/server";
import { episodeStore } from "@/lib/store";
import { updateUserPlaybackState } from "@/lib/playback-store";
import { getEpisodesForUser, resolveRequestUserEmail } from "@/lib/user-library";

export async function GET(request: NextRequest) {
  const email = await resolveRequestUserEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const episodes = await getEpisodesForUser(email);
  return NextResponse.json({
    episodes,
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
}

export async function DELETE(request: NextRequest) {
  const email = await resolveRequestUserEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const id = request.nextUrl.searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ error: "`id` query param is required." }, { status: 400 });
  }
  // Remove from this user's personal library without destroying shared cached transcripts for other users
  await updateUserPlaybackState(email, { removeLibraryEpisodeId: id });
  // Only delete from local dev cache if running outside Cloud Run
  if (!process.env.K_SERVICE) {
    await episodeStore.delete(id);
  }
  return NextResponse.json({ deleted: id });
}

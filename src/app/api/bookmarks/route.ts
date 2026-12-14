import { NextRequest, NextResponse } from "next/server";
import {
  BookmarkAttribute,
  createBookmark,
  deleteBookmark,
  listPodcastHotspots,
  listUserBookmarks,
} from "@/lib/bookmark-store";
import { episodeStore } from "@/lib/store";
import { resolveRequestUserEmail } from "@/lib/user-library";

export async function GET(request: NextRequest) {
  const email = await resolveRequestUserEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const episodeId = request.nextUrl.searchParams.get("episodeId")?.trim() || undefined;
  const scope = request.nextUrl.searchParams.get("scope")?.trim() || "user";

  if (scope === "podcast" && episodeId) {
    const { bookmarks, hotspots } = await listPodcastHotspots(episodeId);
    return NextResponse.json({ scope: "podcast", episodeId, bookmarks, hotspots });
  }

  const bookmarks = await listUserBookmarks(email, episodeId);
  return NextResponse.json({ scope: "user", email, episodeId: episodeId || null, bookmarks });
}

export async function POST(request: NextRequest) {
  const email = await resolveRequestUserEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      episodeId?: string;
      podcastTitle?: string;
      episodeTitle?: string;
      artworkUrl?: string;
      timestampMs?: number;
      segmentText?: string;
      attribute?: BookmarkAttribute;
      note?: string;
      question?: string;
      response?: string;
      model?: string;
    };

    if (!body.episodeId) {
      return NextResponse.json({ error: "`episodeId` is required." }, { status: 400 });
    }

    const ep = await episodeStore.getById(body.episodeId);
    const timestampMs =
      typeof body.timestampMs === "number" && Number.isFinite(body.timestampMs)
        ? Math.max(0, Math.round(body.timestampMs))
        : 0;

    // Resolve closest transcript segment text if not provided
    let segmentText = body.segmentText?.trim();
    if (!segmentText && ep?.segments?.length) {
      const seg =
        ep.segments.find((s) => timestampMs >= s.startMs && timestampMs < s.endMs) ||
        ep.segments.filter((s) => s.startMs <= timestampMs).slice(-1)[0] ||
        ep.segments[0];
      segmentText = seg?.text;
    }

    const attribute: BookmarkAttribute =
      body.attribute === "Unpack" ? "Unpack" : "Bookmark";

    const bookmark = await createBookmark({
      userEmail: email,
      episodeId: body.episodeId,
      podcastTitle: body.podcastTitle || ep?.podcastTitle || "Podcast",
      episodeTitle: body.episodeTitle || ep?.title || "Episode",
      artworkUrl: body.artworkUrl || ep?.artworkUrl,
      timestampMs,
      segmentText,
      attribute,
      note: body.note,
      question: body.question,
      response: body.response,
      model: body.model,
    });

    return NextResponse.json({ bookmark }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to save bookmark.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const email = await resolveRequestUserEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const id = request.nextUrl.searchParams.get("id")?.trim();
  const episodeId = request.nextUrl.searchParams.get("episodeId")?.trim() || undefined;
  if (!id) {
    return NextResponse.json({ error: "`id` query param is required." }, { status: 400 });
  }

  const deleted = await deleteBookmark(email, id, episodeId);
  return NextResponse.json({ deleted, id });
}

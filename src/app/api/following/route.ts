import { NextRequest, NextResponse } from "next/server";
import {
  FollowedPodcast,
  computeFeedId,
  deleteFollowedPodcast,
  getFollowedPodcast,
  listFollowedPodcasts,
  saveFollowedPodcast,
} from "@/lib/following-store";
import { hydrateFeedEpisode, parseRssFeedDirect } from "@/lib/rss-helpers";
import { resolveRequestUserEmail } from "@/lib/user-library";
import { EpisodeRecord } from "@/lib/types";

export async function GET(request: NextRequest) {
  const email = await resolveRequestUserEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const podcasts = await listFollowedPodcasts(email);
  return NextResponse.json({ podcasts });
}

export async function POST(request: NextRequest) {
  const email = await resolveRequestUserEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      feedUrl?: string;
      podcastTitle?: string;
      author?: string;
      artworkUrl?: string;
      description?: string;
      autoTranscribe?: boolean;
      autoDownload?: boolean;
      queueLatestNow?: boolean;
    };

    const feedUrl = body.feedUrl?.trim();
    if (!feedUrl) {
      return NextResponse.json({ error: "`feedUrl` is required." }, { status: 400 });
    }

    const id = computeFeedId(feedUrl);
    const existing = await getFollowedPodcast(email, id);
    if (existing) {
      return NextResponse.json({ podcast: existing, alreadyFollowed: true });
    }

    const parsed = await parseRssFeedDirect(feedUrl);
    const now = new Date().toISOString();
    const latest = parsed.episodes[0];

    const record: FollowedPodcast = {
      id,
      feedUrl,
      podcastTitle: body.podcastTitle?.trim() || parsed.podcastTitle,
      author: body.author?.trim(),
      artworkUrl: body.artworkUrl || parsed.artworkUrl,
      description: body.description || parsed.description,
      autoTranscribe:
        typeof body.autoDownload === "boolean"
          ? body.autoDownload
          : body.autoTranscribe !== false,
      seenGuids: parsed.episodes.map((e) => e.guid),
      lastCheckedAt: now,
      latestEpisodeTitle: latest?.title,
      latestPubDate: latest?.pubDate,
      followedAt: now,
    };

    await saveFollowedPodcast(email, record);

    let queuedEpisode: EpisodeRecord | null = null;
    if (body.queueLatestNow && latest) {
      queuedEpisode = await hydrateFeedEpisode(latest, record.podcastTitle);
    }

    return NextResponse.json(
      {
        podcast: record,
        queuedEpisode,
      },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to follow podcast.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const email = await resolveRequestUserEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      id?: string;
      autoTranscribe?: boolean;
      autoDownload?: boolean;
    };
    if (!body.id) {
      return NextResponse.json({ error: "`id` is required." }, { status: 400 });
    }
    const existing = await getFollowedPodcast(email, body.id);
    if (!existing) {
      return NextResponse.json({ error: "Followed podcast not found." }, { status: 404 });
    }
    const nextAuto =
      typeof body.autoDownload === "boolean"
        ? body.autoDownload
        : Boolean(body.autoTranscribe);
    const updated = await saveFollowedPodcast(email, {
      ...existing,
      autoTranscribe: nextAuto,
    });
    return NextResponse.json({ podcast: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update followed podcast.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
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
  await deleteFollowedPodcast(email, id);
  return NextResponse.json({ deleted: id });
}

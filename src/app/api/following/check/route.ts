import { NextRequest, NextResponse } from "next/server";
import {
  getFollowedPodcast,
  listFollowedPodcasts,
  saveFollowedPodcast,
} from "@/lib/following-store";
import { hydrateFeedEpisode, parseRssFeedDirect } from "@/lib/rss-helpers";
import { resolveRequestUserEmail } from "@/lib/user-library";
import { EpisodeRecord } from "@/lib/types";

export async function POST(request: NextRequest) {
  const email = await resolveRequestUserEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      id?: string;
      queueLatestIfNoneNew?: boolean;
    };

    const targets = body.id
      ? ([await getFollowedPodcast(email, body.id)].filter(Boolean) as Awaited<
          ReturnType<typeof listFollowedPodcasts>
        >)
      : await listFollowedPodcasts(email);

    const newEpisodes: EpisodeRecord[] = [];
    const now = new Date().toISOString();

    for (const podcast of targets) {
      try {
        const parsed = await parseRssFeedDirect(podcast.feedUrl);
        const seen = new Set(podcast.seenGuids || []);
        const unseen = parsed.episodes.filter((ep) => !seen.has(ep.guid));
        const shouldAutoDownload = Boolean(podcast.autoTranscribe);

        // Only auto-download & auto-add to Next Up for shows with Auto-download enabled
        // (or when explicitly triggered for a specific show with queueLatestIfNoneNew)
        if (shouldAutoDownload) {
          for (const ep of unseen.slice(0, 3)) {
            const hydrated = await hydrateFeedEpisode(ep, podcast.podcastTitle);
            newEpisodes.push(hydrated);
          }
        }

        if (
          (unseen.length === 0 || !shouldAutoDownload) &&
          body.queueLatestIfNoneNew &&
          parsed.episodes[0]
        ) {
          const hydrated = await hydrateFeedEpisode(parsed.episodes[0], podcast.podcastTitle);
          newEpisodes.push(hydrated);
        }

        const latest = parsed.episodes[0];
        await saveFollowedPodcast(email, {
          ...podcast,
          seenGuids: [
            ...parsed.episodes.map((e) => e.guid),
            ...(podcast.seenGuids || []),
          ],
          lastCheckedAt: now,
          latestEpisodeTitle: latest?.title || podcast.latestEpisodeTitle,
          latestPubDate: latest?.pubDate || podcast.latestPubDate,
        });
      } catch (err) {
        console.warn(`[following/check] Failed checking ${podcast.podcastTitle}:`, err);
      }
    }

    const updatedPodcasts = await listFollowedPodcasts(email);

    return NextResponse.json({
      checkedCount: targets.length,
      newEpisodes,
      podcasts: updatedPodcasts,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to check followed podcasts.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import {
  getFollowedPodcast,
  listFollowedPodcasts,
  saveFollowedPodcast,
} from "@/lib/following-store";
import { hydrateFeedEpisode, parseRssFeedDirect } from "@/lib/rss-helpers";
import { EpisodeRecord } from "@/lib/types";

/**
 * POST /api/following/check
 * Checks followed podcasts' RSS feeds for new episodes not yet in `seenGuids`.
 * Newly discovered episodes are hydrated (checking Firestore+GCS first) and returned
 * so the client automatically adds them to the "Next Up" queue for proactive transcription.
 *
 * Pass `{ id, queueLatestIfNoneNew: true }` to force-queue the latest episode of a show.
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      id?: string;
      queueLatestIfNoneNew?: boolean;
    };

    const targets = body.id
      ? ([await getFollowedPodcast(body.id)].filter(Boolean) as Awaited<
          ReturnType<typeof listFollowedPodcasts>
        >)
      : await listFollowedPodcasts();

    const newEpisodes: EpisodeRecord[] = [];
    const now = new Date().toISOString();

    for (const podcast of targets) {
      if (!body.id && !podcast.autoTranscribe) continue;

      try {
        const parsed = await parseRssFeedDirect(podcast.feedUrl);
        const seen = new Set(podcast.seenGuids || []);
        const unseen = parsed.episodes.filter((ep) => !seen.has(ep.guid));

        // Cap to at most 3 brand-new episodes per check to avoid flooding the queue
        for (const ep of unseen.slice(0, 3)) {
          const hydrated = await hydrateFeedEpisode(ep, podcast.podcastTitle);
          newEpisodes.push(hydrated);
        }

        if (unseen.length === 0 && body.queueLatestIfNoneNew && parsed.episodes[0]) {
          const hydrated = await hydrateFeedEpisode(parsed.episodes[0], podcast.podcastTitle);
          newEpisodes.push(hydrated);
        }

        const latest = parsed.episodes[0];
        await saveFollowedPodcast({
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

    const updatedPodcasts = await listFollowedPodcasts();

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

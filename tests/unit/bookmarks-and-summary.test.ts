import { describe, expect, it } from "vitest";
import {
  EpisodeBookmark,
  aggregatePodcastHotspots,
  buildPodcastKey,
  computeHotspotBucketSec,
  hashUserId,
} from "@/lib/bookmark-store";

describe("Bookmark hierarchy, deterministic userHash, and hotspots (Changelist 2.1)", () => {
  it("computes a deterministic, case-insensitive SHA-256 userHash", () => {
    const h1 = hashUserId("Barry.Searle@gmail.com ");
    const h2 = hashUserId("barry.searle@gmail.com");
    const h3 = hashUserId("gabriela.searle@gmail.com");

    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it("produces stable Firestore podcast keys shared across user->podcast and podcast->bookmark hierarchies", () => {
    const k1 = buildPodcastKey("ep-123-abc");
    const k2 = buildPodcastKey("ep-123-abc");
    expect(k1).toBe("ep-123-abc");
    expect(k1).toBe(k2);

    const longKey = buildPodcastKey("x".repeat(200), "Big Tech", "AI Agents");
    expect(longKey).toHaveLength(32);
  });

  it("buckets timestamps into 30-second hotspot windows and ranks the most bookmarked locations first", () => {
    expect(computeHotspotBucketSec(0)).toBe(0);
    expect(computeHotspotBucketSec(29_999)).toBe(0);
    expect(computeHotspotBucketSec(30_000)).toBe(30);
    expect(computeHotspotBucketSec(125_000)).toBe(120);

    const sampleBookmarks: EpisodeBookmark[] = [
      {
        id: "bm-1",
        userEmail: "a@example.com",
        userHash: hashUserId("a@example.com"),
        podcastKey: "ep-1",
        podcastTitle: "Show",
        episodeId: "ep-1",
        episodeTitle: "Episode",
        timestampMs: 65_000,
        bucketSec: 60,
        segmentText: "Opening claim.",
        attribute: "Bookmark",
        kind: "bookmark",
        createdAt: "2026-12-14T00:00:00.000Z",
      },
      {
        id: "bm-2",
        userEmail: "a@example.com",
        userHash: hashUserId("a@example.com"),
        podcastKey: "ep-1",
        podcastTitle: "Show",
        episodeId: "ep-1",
        episodeTitle: "Episode",
        timestampMs: 124_000,
        bucketSec: 120,
        segmentText: "Controversial thesis point.",
        attribute: "Unpack",
        kind: "unpack",
        question: "Doesn't this ignore inference cost?",
        response: "Yes, inference cost is the main counter-argument.",
        createdAt: "2026-12-14T00:01:00.000Z",
      },
      {
        id: "bm-3",
        userEmail: "b@example.com",
        userHash: hashUserId("b@example.com"),
        podcastKey: "ep-1",
        podcastTitle: "Show",
        episodeId: "ep-1",
        episodeTitle: "Episode",
        timestampMs: 138_000,
        bucketSec: 120,
        segmentText: "Controversial thesis point.",
        attribute: "Bookmark",
        kind: "bookmark",
        createdAt: "2026-12-14T00:02:00.000Z",
      },
    ];

    const hotspots = aggregatePodcastHotspots(sampleBookmarks);
    expect(hotspots).toHaveLength(2);
    expect(hotspots[0].bucketSec).toBe(120);
    expect(hotspots[0].count).toBe(2);
    expect(hotspots[0].unpackCount).toBe(1);
    expect(hotspots[1].bucketSec).toBe(60);
    expect(hotspots[1].count).toBe(1);
  });
});

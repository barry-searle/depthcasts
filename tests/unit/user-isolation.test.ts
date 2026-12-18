import { describe, expect, it, vi } from "vitest";
import { SAMPLE_EPISODES } from "@/lib/sample-episodes";
import type { EpisodeRecord } from "@/lib/types";
import type { UserPlaybackState } from "@/lib/playback-store";

const BARRY_EPISODE: EpisodeRecord = {
  id: "ep-barry-tech-1",
  guid: "guid-barry-1",
  title: "Barry's Big Technology Episode",
  podcastTitle: "Big Technology Podcast",
  audioUrl: "https://example.com/barry.mp3",
  transcriptStatus: "ready",
  segments: [
    {
      startMs: 0,
      endMs: 5000,
      speaker: "Host",
      text: "Welcome to Big Technology.",
    },
  ],
  ingestedAt: "2026-12-10T00:00:00.000Z",
};

const GABRIELA_EPISODE: EpisodeRecord = {
  id: "ep-gabriela-design-1",
  guid: "guid-gabriela-1",
  title: "Gabriela's Architecture Episode",
  podcastTitle: "Design Matters",
  audioUrl: "https://example.com/gabriela.mp3",
  transcriptStatus: "ready",
  segments: [
    {
      startMs: 0,
      endMs: 4000,
      speaker: "Host",
      text: "Welcome to Design Matters.",
    },
  ],
  ingestedAt: "2026-12-11T00:00:00.000Z",
};

const playbackStateByEmail: Record<string, UserPlaybackState> = {
  "barry.searle@gmail.com": {
    lastEpisodeId: BARRY_EPISODE.id,
    libraryEpisodeIds: [BARRY_EPISODE.id],
    nextUpOrder: [BARRY_EPISODE.id],
    playedEpisodeIds: [],
    totalListeningSec: 1800,
    unpackCount: 5,
    progressByEpisode: {},
    updatedAt: "2026-12-11T00:00:00.000Z",
  },
  "gabriela.searle@gmail.com": {
    libraryEpisodeIds: [GABRIELA_EPISODE.id],
    nextUpOrder: [GABRIELA_EPISODE.id],
    playedEpisodeIds: [],
    totalListeningSec: 120,
    unpackCount: 1,
    progressByEpisode: {},
    updatedAt: "2026-12-11T00:00:00.000Z",
  },
  "brandnew@example.com": {
    playedEpisodeIds: [],
    totalListeningSec: 0,
    unpackCount: 0,
    progressByEpisode: {},
    updatedAt: new Date(0).toISOString(),
  },
};

vi.mock("@/lib/store", () => ({
  episodeStore: {
    listAll: vi.fn(async () => [BARRY_EPISODE, GABRIELA_EPISODE, ...SAMPLE_EPISODES]),
  },
}));

vi.mock("@/lib/playback-store", () => ({
  getUserPlaybackState: vi.fn(async (email: string) => {
    return (
      playbackStateByEmail[email.toLowerCase()] || {
        playedEpisodeIds: [],
        totalListeningSec: 0,
        unpackCount: 0,
        progressByEpisode: {},
        updatedAt: new Date(0).toISOString(),
      }
    );
  }),
}));

vi.mock("@/lib/following-store", () => ({
  listFollowedPodcasts: vi.fn(async (email: string) => {
    if (email.toLowerCase() === "follower@example.com") {
      return [{ id: "pod-1", feedUrl: "https://example.com/rss", title: "Test Show" }];
    }
    return [];
  }),
}));

import { getEpisodesForUser, getUserLandingState } from "@/lib/user-library";

describe("Per-user library isolation (Changelist 1.8)", () => {
  it("gives a brand-new user strictly the ready-to-unpack bundled starter sample podcast and none of Barry's episodes", async () => {
    const eps = await getEpisodesForUser("brandnew@example.com");
    expect(eps).toHaveLength(1);
    expect(eps[0].id).toBe("sample-ai-moats-2026");
    expect(eps[0].id).toBe(SAMPLE_EPISODES[0].id);
    expect(eps[0].transcriptStatus).toBe("ready");
    expect(eps[0].segments.length).toBeGreaterThan(0);
    expect(eps.some((e) => e.id === BARRY_EPISODE.id)).toBe(false);
    expect(eps.some((e) => e.id === GABRIELA_EPISODE.id)).toBe(false);
  });

  it("migrates a user previously stuck on the retired ezra-klein-de089b05 stub to the starter sample", async () => {
    playbackStateByEmail["legacytest@example.com"] = {
      lastEpisodeId: "ezra-klein-de089b05",
      libraryEpisodeIds: ["ezra-klein-de089b05"],
      playedEpisodeIds: [],
      totalListeningSec: 0,
      unpackCount: 0,
      progressByEpisode: {},
      updatedAt: "2026-12-16T00:00:00.000Z",
    };
    const eps = await getEpisodesForUser("legacytest@example.com");
    expect(eps).toHaveLength(1);
    expect(eps[0].id).toBe("sample-ai-moats-2026");
    expect(eps[0].segments.length).toBeGreaterThan(0);
  });

  it("isolates Gabriela's library from Barry's library", async () => {
    const gabrielaEps = await getEpisodesForUser("gabriela.searle@gmail.com");
    expect(gabrielaEps.map((e) => e.id)).toEqual([GABRIELA_EPISODE.id]);
    expect(gabrielaEps.some((e) => e.id === BARRY_EPISODE.id)).toBe(false);

    const barryEps = await getEpisodesForUser("barry.searle@gmail.com");
    expect(barryEps.map((e) => e.id)).toEqual([BARRY_EPISODE.id]);
    expect(barryEps.some((e) => e.id === GABRIELA_EPISODE.id)).toBe(false);
  });

  it("reuses shared transcript cache when another user adds an already-transcribed episode", async () => {
    playbackStateByEmail["shareduser@example.com"] = {
      libraryEpisodeIds: [BARRY_EPISODE.id],
      playedEpisodeIds: [],
      totalListeningSec: 0,
      unpackCount: 0,
      progressByEpisode: {},
      updatedAt: "2026-12-11T00:00:00.000Z",
    };
    const eps = await getEpisodesForUser("shareduser@example.com");
    expect(eps).toHaveLength(1);
    expect(eps[0].id).toBe(BARRY_EPISODE.id);
    expect(eps[0].segments).toHaveLength(1);
    expect(eps[0].transcriptStatus).toBe("ready");
  });

  it("routes brand-new users straight to Discover and returning users to Player", async () => {
    const newUserLanding = await getUserLandingState("brandnew@example.com");
    expect(newUserLanding.isNewUser).toBe(true);

    const returningWithEpisode = await getUserLandingState("gabriela.searle@gmail.com");
    expect(returningWithEpisode.isNewUser).toBe(false);

    const returningWithFollow = await getUserLandingState("follower@example.com");
    expect(returningWithFollow.isNewUser).toBe(false);
  });
});

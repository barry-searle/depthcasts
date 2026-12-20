import { describe, expect, it } from "vitest";
import { computeOfflineCachePlan, formatBytes } from "@/lib/offline-cache";
import { deriveTranscriptBadgeState } from "@/lib/transcript-status";

describe("Offline PWA Cache Planner & Transcript Status Badges (Changelist 3.0)", () => {
  it("pre-caches active episode + next 2 Up Next episodes and evicts unpinned completed or out-of-window episodes", () => {
    const plan = computeOfflineCachePlan({
      activeEpisodeId: "ep-active",
      upNextIds: ["ep-1", "ep-2", "ep-3", "ep-4"],
      existingEntries: [
        { episodeId: "ep-done-unpinned", pinned: false },
        { episodeId: "ep-done-pinned", pinned: true },
        { episodeId: "ep-old-unpinned", pinned: false },
        { episodeId: "ep-1", pinned: false },
      ],
      completedIds: new Set(["ep-done-unpinned", "ep-done-pinned"]),
      maxUpNextPrefetch: 2,
    });

    expect(plan.toCacheIds).toEqual(["ep-active", "ep-1", "ep-2"]);
    expect(plan.toEvictIds).toContain("ep-done-unpinned");
    expect(plan.toEvictIds).toContain("ep-old-unpinned");
    // Manual "Keep Offline" pin must NEVER be auto-evicted even when completed
    expect(plan.toEvictIds).not.toContain("ep-done-pinned");
    expect(plan.toEvictIds).not.toContain("ep-1");
  });

  it("skips completed episodes when choosing next 2 Up Next episodes to pre-cache", () => {
    const plan = computeOfflineCachePlan({
      activeEpisodeId: "ep-active",
      upNextIds: ["ep-completed", "ep-next-a", "ep-next-b", "ep-next-c"],
      existingEntries: [],
      completedIds: new Set(["ep-completed"]),
      maxUpNextPrefetch: 2,
    });

    expect(plan.toCacheIds).toEqual(["ep-active", "ep-next-a", "ep-next-b"]);
  });

  it("derives accurate Transcript Status Badge states (Unpack Ready, Transcribing, Transcribe)", () => {
    expect(deriveTranscriptBadgeState({ segmentCount: 42 })).toBe("ready");
    expect(deriveTranscriptBadgeState({ transcriptStatus: "ready" })).toBe("ready");
    expect(deriveTranscriptBadgeState({ queueStatus: "transcribing" })).toBe("transcribing");
    expect(deriveTranscriptBadgeState({ queueStatus: "queued" })).toBe("transcribing");
    expect(
      deriveTranscriptBadgeState({ segmentCount: 0, transcriptStatus: "whisper_required" })
    ).toBe("untranscribed");
  });

  it("formats storage sizes cleanly", () => {
    expect(formatBytes(0)).toBe("0 MB");
    expect(formatBytes(512 * 1024)).toBe("512 KB");
    expect(formatBytes(25 * 1024 * 1024)).toBe("25.0 MB");
    expect(formatBytes(1.5 * 1024 * 1024 * 1024)).toBe("1.50 GB");
  });
});

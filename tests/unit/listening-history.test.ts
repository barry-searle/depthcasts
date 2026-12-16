import { describe, expect, it, vi } from "vitest";

// In-memory fake Firestore that faithfully models nested subcollections so we verify
// the exact `users/<email>/podcasts/<podcastKey>/daily_listening/<YYYY-MM-DD>` hierarchy!
const fakeDocs = new Map<string, Record<string, unknown>>();

function makeDocRef(path: string) {
  return {
    path,
    id: path.split("/").pop() || "",
    get: async () => {
      const data = fakeDocs.get(path);
      return {
        exists: data !== undefined,
        id: path.split("/").pop() || "",
        data: () => data,
      };
    },
    collection: (sub: string) => makeColRef(`${path}/${sub}`),
  };
}

function makeColRef(colPath: string) {
  return {
    doc: (id: string) => makeDocRef(`${colPath}/${id}`),
    get: async () => {
      const prefix = `${colPath}/`;
      const docs: Array<{ id: string; data: () => Record<string, unknown> }> = [];
      for (const [k, v] of fakeDocs.entries()) {
        if (k.startsWith(prefix) && !k.slice(prefix.length).includes("/")) {
          docs.push({ id: k.slice(prefix.length), data: () => v });
        }
      }
      return { docs };
    },
  };
}

vi.mock("@google-cloud/firestore", () => {
  class FakeFirestore {
    collection(name: string) {
      return makeColRef(name);
    }
    batch() {
      const ops: Array<() => void> = [];
      return {
        set: (ref: { path: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
          ops.push(() => {
            const prev = opts?.merge ? fakeDocs.get(ref.path) || {} : {};
            fakeDocs.set(ref.path, { ...prev, ...data });
          });
        },
        commit: async () => {
          for (const op of ops) op();
        },
      };
    }
  }
  return { Firestore: FakeFirestore };
});

import {
  getEpisodeListeningHistory,
  normalizeDateKey,
  purgeUserListeningHistoryFromMemory,
  recordDailyListeningSession,
  secondsToMinutes,
} from "@/lib/listening-history-store";

describe("Daily listening histogram & furthest-point tracking", () => {
  it("normalizes date keys and converts seconds to tenths of minutes", () => {
    expect(normalizeDateKey("2026-12-16")).toBe("2026-12-16");
    expect(normalizeDateKey("not-a-date")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(secondsToMinutes(90)).toBe(1.5);
    expect(secondsToMinutes(600)).toBe(10);
  });

  it("persists daily minutes & high-water furthest position to Firestore daily_listening subcollection", async () => {
    fakeDocs.clear();
    const email = "hist-test@example.com";
    const epId = "ep-histogram-1";
    purgeUserListeningHistoryFromMemory(email);

    // Day 1 session 1: listened 300s (5m), reached 10:00 (600_000ms)
    await recordDailyListeningSession({
      userEmail: email,
      episodeId: epId,
      podcastTitle: "Signal & Noise",
      episodeTitle: "Episode 1",
      positionMs: 600_000,
      addedListeningSec: 300,
      sessionDate: "2026-12-14",
      sessionEnded: true,
    });

    // Day 1 session 2: listened another 180s (3m), rewound to 05:00 (300_000ms) -> furthest stays 10:00
    await recordDailyListeningSession({
      userEmail: email,
      episodeId: epId,
      positionMs: 300_000,
      addedListeningSec: 180,
      sessionDate: "2026-12-14",
      sessionEnded: true,
    });

    // Day 2 session: listened 900s (15m), reached 25:00 (1_500_000ms)
    await recordDailyListeningSession({
      userEmail: email,
      episodeId: epId,
      positionMs: 1_500_000,
      addedListeningSec: 900,
      sessionDate: "2026-12-16",
      sessionEnded: true,
    });

    // Verify exact Firestore hierarchy paths were written
    expect(fakeDocs.has(`users/${email}/podcasts/${epId}`)).toBe(true);
    expect(fakeDocs.has(`users/${email}/podcasts/${epId}/daily_listening/2026-12-14`)).toBe(true);
    expect(fakeDocs.has(`users/${email}/podcasts/${epId}/daily_listening/2026-12-16`)).toBe(true);

    // Clear in-memory mirror to prove getEpisodeListeningHistory reads directly from Firestore
    purgeUserListeningHistoryFromMemory(email);

    const history = await getEpisodeListeningHistory(email, epId);
    expect(history.furthestPositionMs).toBe(1_500_000);
    expect(history.totalListenedSec).toBe(1380);
    expect(history.dailyListening).toHaveLength(2);
    expect(history.dailyListening[0]).toMatchObject({
      date: "2026-12-14",
      listenedSec: 480,
      listenedMinutes: 8,
      sessionCount: 2,
      furthestPositionMs: 600_000,
    });
    expect(history.dailyListening[1]).toMatchObject({
      date: "2026-12-16",
      listenedSec: 900,
      listenedMinutes: 15,
      sessionCount: 1,
      furthestPositionMs: 1_500_000,
    });
  });
});

import { Firestore } from "@google-cloud/firestore";
import { normalizeEmail } from "./admin-store";
import { buildPodcastKey, hashUserId } from "./bookmark-store";

const PROJECT_ID =
  process.env.GCP_PROJECT_ID?.trim() ||
  process.env.WHISPER_GCP_PROJECT?.trim() ||
  "intellicast-516918";

let db: Firestore | null = null;
function getDb(): Firestore {
  if (!db) {
    db = new Firestore({ projectId: PROJECT_ID, ignoreUndefinedProperties: true });
  }
  return db;
}

export interface DailyListeningEntry {
  date: string; // YYYY-MM-DD
  episodeId: string;
  podcastKey: string;
  listenedSec: number;
  listenedMinutes: number;
  sessionCount: number;
  furthestPositionMs: number;
  updatedAt: string;
}

export interface EpisodeListeningHistory {
  episodeId: string;
  podcastKey: string;
  furthestPositionMs: number;
  totalListenedSec: number;
  firstListenedAt: string | null;
  lastListenedAt: string | null;
  dailyListening: DailyListeningEntry[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Normalizes a calendar date key (`YYYY-MM-DD`), defaulting to UTC today if missing/invalid.
 */
export function normalizeDateKey(dateStr?: string): string {
  if (dateStr && DATE_RE.test(dateStr.trim())) {
    return dateStr.trim();
  }
  return new Date().toISOString().slice(0, 10);
}

export function secondsToMinutes(sec: number): number {
  const safe = Math.max(0, sec);
  return Math.round((safe / 60) * 10) / 10;
}

// Local in-memory mirror for dev/offline/test environments
const memoryDaily = new Map<string, DailyListeningEntry>();
const memoryMeta = new Map<
  string,
  {
    furthestPositionMs: number;
    totalListenedSec: number;
    firstListenedAt: string;
    lastListenedAt: string;
  }
>();

function metaKey(email: string, podcastKey: string): string {
  return `${normalizeEmail(email)}::${podcastKey}`;
}

function dailyKey(email: string, podcastKey: string, date: string): string {
  return `${normalizeEmail(email)}::${podcastKey}::${date}`;
}

export function purgeUserListeningHistoryFromMemory(email: string): void {
  const prefix = `${normalizeEmail(email)}::`;
  for (const k of Array.from(memoryDaily.keys())) {
    if (k.startsWith(prefix)) memoryDaily.delete(k);
  }
  for (const k of Array.from(memoryMeta.keys())) {
    if (k.startsWith(prefix)) memoryMeta.delete(k);
  }
}

/**
 * Records a listening session update (or session end) into Firestore under:
 * - `users/<email>/podcasts/<podcastKey>` (furthestPositionMs, totalListenedSec, timestamps)
 * - `users/<email>/podcasts/<podcastKey>/daily_listening/<YYYY-MM-DD>` (per-day minutes & sessions)
 */
export async function recordDailyListeningSession(input: {
  userEmail: string;
  episodeId: string;
  podcastTitle?: string;
  episodeTitle?: string;
  positionMs?: number;
  durationMs?: number;
  addedListeningSec?: number;
  sessionDate?: string;
  sessionEnded?: boolean;
}): Promise<DailyListeningEntry | null> {
  const email = normalizeEmail(input.userEmail);
  const podcastKey = buildPodcastKey(input.episodeId, input.podcastTitle, input.episodeTitle);
  const date = normalizeDateKey(input.sessionDate);
  const now = new Date().toISOString();
  const userHash = hashUserId(email);

  const posMs =
    typeof input.positionMs === "number" && Number.isFinite(input.positionMs)
      ? Math.max(0, Math.round(input.positionMs))
      : 0;
  const addedSec =
    typeof input.addedListeningSec === "number" && Number.isFinite(input.addedListeningSec)
      ? Math.max(0, Math.min(3600, Math.round(input.addedListeningSec)))
      : 0;

  if (posMs === 0 && addedSec === 0 && !input.sessionEnded) {
    return null;
  }

  // Update in-memory mirror immediately
  const mKey = metaKey(email, podcastKey);
  const prevMeta = memoryMeta.get(mKey);
  const nextMetaFurthest = Math.max(prevMeta?.furthestPositionMs || 0, posMs);
  const nextMetaSec = (prevMeta?.totalListenedSec || 0) + addedSec;
  memoryMeta.set(mKey, {
    furthestPositionMs: nextMetaFurthest,
    totalListenedSec: nextMetaSec,
    firstListenedAt: prevMeta?.firstListenedAt || now,
    lastListenedAt: now,
  });

  const dKey = dailyKey(email, podcastKey, date);
  const prevDaily = memoryDaily.get(dKey);
  const memListenedSec = (prevDaily?.listenedSec || 0) + addedSec;
  const memEntry: DailyListeningEntry = {
    date,
    episodeId: input.episodeId,
    podcastKey,
    listenedSec: memListenedSec,
    listenedMinutes: secondsToMinutes(memListenedSec),
    sessionCount: (prevDaily?.sessionCount || 0) + (input.sessionEnded ? 1 : 0),
    furthestPositionMs: Math.max(prevDaily?.furthestPositionMs || 0, posMs),
    updatedAt: now,
  };
  memoryDaily.set(dKey, memEntry);

  try {
    const firestore = getDb();
    const podcastRef = firestore
      .collection("users")
      .doc(email)
      .collection("podcasts")
      .doc(podcastKey);
    const dailyRef = podcastRef.collection("daily_listening").doc(date);

    const [podcastSnap, dailySnap] = await Promise.all([podcastRef.get(), dailyRef.get()]);
    const existingPodcast = podcastSnap.exists
      ? (podcastSnap.data() as {
          furthestPositionMs?: number;
          totalListenedSec?: number;
          firstListenedAt?: string;
        })
      : undefined;
    const existingDaily = dailySnap.exists
      ? (dailySnap.data() as Partial<DailyListeningEntry>)
      : undefined;

    const mergedFurthest = Math.max(existingPodcast?.furthestPositionMs || 0, posMs);
    const mergedTotalSec = (existingPodcast?.totalListenedSec || 0) + addedSec;

    const nextDailySec = (existingDaily?.listenedSec || 0) + addedSec;
    const nextDailyEntry: DailyListeningEntry = {
      date,
      episodeId: input.episodeId,
      podcastKey,
      listenedSec: nextDailySec,
      listenedMinutes: secondsToMinutes(nextDailySec),
      sessionCount:
        (existingDaily?.sessionCount || 0) + (input.sessionEnded ? 1 : existingDaily ? 0 : 1),
      furthestPositionMs: Math.max(existingDaily?.furthestPositionMs || 0, posMs),
      updatedAt: now,
    };

    const batch = firestore.batch();
    batch.set(
      podcastRef,
      {
        podcastKey,
        episodeId: input.episodeId,
        ...(input.podcastTitle ? { podcastTitle: input.podcastTitle } : {}),
        ...(input.episodeTitle ? { episodeTitle: input.episodeTitle } : {}),
        ...(typeof input.durationMs === "number" && input.durationMs > 0
          ? { durationMs: Math.round(input.durationMs) }
          : {}),
        userEmail: email,
        userHash,
        furthestPositionMs: mergedFurthest,
        totalListenedSec: mergedTotalSec,
        firstListenedAt: existingPodcast?.firstListenedAt || now,
        lastListenedAt: now,
        updatedAt: now,
      },
      { merge: true }
    );

    batch.set(
      dailyRef,
      {
        ...nextDailyEntry,
        userEmail: email,
        userHash,
      },
      { merge: true }
    );

    await batch.commit();
    memoryDaily.set(dKey, nextDailyEntry);
    return nextDailyEntry;
  } catch (err) {
    console.warn("[listening-history-store] Firestore write failed (kept in memory):", err);
    return memEntry;
  }
}

/**
 * Loads the furthest point reached and chronological daily listening histogram
 * from `users/<email>/podcasts/<podcastKey>/daily_listening/*`.
 */
export async function getEpisodeListeningHistory(
  userEmail: string,
  episodeId: string
): Promise<EpisodeListeningHistory> {
  const email = normalizeEmail(userEmail);
  const podcastKey = buildPodcastKey(episodeId);

  const dailyByDate = new Map<string, DailyListeningEntry>();
  let furthestPositionMs = 0;
  let totalListenedSec = 0;
  let firstListenedAt: string | null = null;
  let lastListenedAt: string | null = null;

  try {
    const firestore = getDb();
    const podcastRef = firestore
      .collection("users")
      .doc(email)
      .collection("podcasts")
      .doc(podcastKey);

    const [podcastSnap, dailySnap] = await Promise.all([
      podcastRef.get(),
      podcastRef.collection("daily_listening").get(),
    ]);

    if (podcastSnap.exists) {
      const p = podcastSnap.data() as {
        furthestPositionMs?: number;
        totalListenedSec?: number;
        firstListenedAt?: string;
        lastListenedAt?: string;
      };
      furthestPositionMs = Math.max(furthestPositionMs, p.furthestPositionMs || 0);
      totalListenedSec = Math.max(totalListenedSec, p.totalListenedSec || 0);
      firstListenedAt = p.firstListenedAt || null;
      lastListenedAt = p.lastListenedAt || null;
    }

    for (const doc of dailySnap.docs) {
      const raw = doc.data() as Partial<DailyListeningEntry>;
      const date = normalizeDateKey(raw.date || doc.id);
      const sec = typeof raw.listenedSec === "number" ? Math.max(0, raw.listenedSec) : 0;
      const entry: DailyListeningEntry = {
        date,
        episodeId: raw.episodeId || episodeId,
        podcastKey,
        listenedSec: sec,
        listenedMinutes:
          typeof raw.listenedMinutes === "number" ? raw.listenedMinutes : secondsToMinutes(sec),
        sessionCount: typeof raw.sessionCount === "number" ? raw.sessionCount : 1,
        furthestPositionMs:
          typeof raw.furthestPositionMs === "number" ? Math.max(0, raw.furthestPositionMs) : 0,
        updatedAt: raw.updatedAt || "",
      };
      dailyByDate.set(date, entry);
      furthestPositionMs = Math.max(furthestPositionMs, entry.furthestPositionMs);
    }
  } catch (err) {
    console.warn("[listening-history-store] Firestore read failed, using memory:", err);
  }

  // Merge any in-memory entries (e.g., offline dev or tests)
  const prefix = `${email}::${podcastKey}::`;
  for (const [k, entry] of memoryDaily.entries()) {
    if (!k.startsWith(prefix)) continue;
    const existing = dailyByDate.get(entry.date);
    if (!existing || entry.listenedSec > existing.listenedSec) {
      dailyByDate.set(entry.date, entry);
    }
    furthestPositionMs = Math.max(furthestPositionMs, entry.furthestPositionMs);
  }

  const memMeta = memoryMeta.get(metaKey(email, podcastKey));
  if (memMeta) {
    furthestPositionMs = Math.max(furthestPositionMs, memMeta.furthestPositionMs);
    totalListenedSec = Math.max(totalListenedSec, memMeta.totalListenedSec);
    if (!firstListenedAt) firstListenedAt = memMeta.firstListenedAt;
    if (!lastListenedAt) lastListenedAt = memMeta.lastListenedAt;
  }

  const dailyListening = Array.from(dailyByDate.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  const sumDailySec = dailyListening.reduce((acc, d) => acc + d.listenedSec, 0);
  if (sumDailySec > totalListenedSec) {
    totalListenedSec = sumDailySec;
  }

  return {
    episodeId,
    podcastKey,
    furthestPositionMs,
    totalListenedSec,
    firstListenedAt,
    lastListenedAt,
    dailyListening,
  };
}

import crypto from "node:crypto";
import { Firestore } from "@google-cloud/firestore";
import { normalizeEmail } from "./admin-store";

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

export type BookmarkAttribute = "Bookmark" | "Unpack";

export interface EpisodeBookmark {
  id: string;
  /** Test-phase user identifier. Strip in production privacy mode to rely solely on `userHash`. */
  userEmail: string;
  /** Deterministic SHA-256 hash of normalized user email for privacy-preserving Q&A analytics. */
  userHash: string;
  podcastKey: string;
  podcastTitle: string;
  episodeId: string;
  episodeTitle: string;
  artworkUrl?: string;
  timestampMs: number;
  /** 30-second bucket for aggregating highly bookmarked podcast locations. */
  bucketSec: number;
  segmentText?: string;
  attribute: BookmarkAttribute;
  kind: "bookmark" | "unpack";
  note?: string;
  question?: string;
  response?: string;
  model?: string;
  createdAt: string;
}

export interface PodcastHotspot {
  bucketSec: number;
  timestampMs: number;
  count: number;
  unpackCount: number;
  sampleText?: string;
}

export interface ListeningSummaryResult {
  episodeId: string;
  podcastTitle: string;
  episodeTitle: string;
  thesis: string;
  perspectiveShift: string;
  verdict: "validated" | "poked_holes" | "nuanced";
  verdictLabel: string;
  verdictExplanation: string;
  keyMoments: Array<{
    timestampMs: number;
    label: string;
    detail: string;
  }>;
  generatedAt: string;
  model: string;
}

/**
 * Deterministic SHA-256 hash of a user's normalized login email.
 * Ready for privacy-preserving storage when test-phase plain email logging is turned off.
 */
export function hashUserId(email: string): string {
  const normalized = normalizeEmail(email);
  const salt = process.env.USER_HASH_SALT?.trim() || "";
  const input = salt ? `${salt}:${normalized}` : normalized;
  return crypto.createHash("sha256").update(input).digest("hex");
}

/**
 * Deterministic Firestore document key for a podcast episode so both
 * `users/<email>/podcasts/<podcastKey>/bookmarks` and
 * `podcast_bookmarks/<podcastKey>/bookmarks` share the exact same key.
 */
export function buildPodcastKey(episodeId: string, podcastTitle?: string, episodeTitle?: string): string {
  const cleanId = episodeId.trim().replace(/[^a-zA-Z0-9_-]/g, "_");
  if (cleanId && cleanId.length <= 120) {
    return cleanId;
  }
  const seed = `${(podcastTitle || "").trim().toLowerCase()}::${(episodeTitle || "").trim().toLowerCase()}::${episodeId}`;
  return crypto.createHash("sha256").update(seed).digest("hex").slice(0, 32);
}

export function computeHotspotBucketSec(timestampMs: number): number {
  const sec = Math.max(0, Math.floor(timestampMs / 1000));
  return Math.floor(sec / 30) * 30;
}

export function aggregatePodcastHotspots(bookmarks: EpisodeBookmark[]): PodcastHotspot[] {
  const byBucket = new Map<
    number,
    { count: number; unpackCount: number; earliestMs: number; sampleText?: string }
  >();

  for (const bm of bookmarks) {
    const bucket = computeHotspotBucketSec(bm.timestampMs);
    const existing = byBucket.get(bucket);
    if (!existing) {
      byBucket.set(bucket, {
        count: 1,
        unpackCount: bm.attribute === "Unpack" ? 1 : 0,
        earliestMs: bm.timestampMs,
        sampleText: bm.segmentText,
      });
    } else {
      existing.count += 1;
      if (bm.attribute === "Unpack") existing.unpackCount += 1;
      if (bm.timestampMs < existing.earliestMs) existing.earliestMs = bm.timestampMs;
      if (!existing.sampleText && bm.segmentText) existing.sampleText = bm.segmentText;
    }
  }

  return Array.from(byBucket.entries())
    .map(([bucketSec, info]) => ({
      bucketSec,
      timestampMs: info.earliestMs,
      count: info.count,
      unpackCount: info.unpackCount,
      sampleText: info.sampleText,
    }))
    .sort((a, b) => b.count - a.count || a.bucketSec - b.bucketSec);
}

// Local in-memory mirror so dev/offline/test environments work seamlessly if Firestore is unavailable
const memoryBookmarks = new Map<string, EpisodeBookmark>();
const memorySummaries = new Map<string, ListeningSummaryResult>();

function summaryKey(email: string, podcastKey: string): string {
  return `${normalizeEmail(email)}::${podcastKey}`;
}

/**
 * Purges any in-memory bookmark and listening-summary cache entries for a deleted user.
 */
export function purgeUserBookmarksFromMemory(email: string): number {
  const normalized = normalizeEmail(email);
  const targetHash = hashUserId(normalized);
  let removed = 0;

  for (const [id, bm] of memoryBookmarks.entries()) {
    if (bm.userEmail === normalized || bm.userHash === targetHash) {
      memoryBookmarks.delete(id);
      removed += 1;
    }
  }

  const prefix = `${normalized}::`;
  for (const key of Array.from(memorySummaries.keys())) {
    if (key.startsWith(prefix)) {
      memorySummaries.delete(key);
    }
  }

  return removed;
}

export async function createBookmark(input: {
  userEmail: string;
  episodeId: string;
  podcastTitle: string;
  episodeTitle: string;
  artworkUrl?: string;
  timestampMs: number;
  segmentText?: string;
  attribute: BookmarkAttribute;
  note?: string;
  question?: string;
  response?: string;
  model?: string;
}): Promise<EpisodeBookmark> {
  const email = normalizeEmail(input.userEmail);
  const userHash = hashUserId(email);
  const podcastKey = buildPodcastKey(input.episodeId, input.podcastTitle, input.episodeTitle);
  const now = new Date().toISOString();
  const id = `bm-${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;
  const timestampMs = Math.max(0, Math.round(input.timestampMs));
  const bucketSec = computeHotspotBucketSec(timestampMs);

  const record: EpisodeBookmark = {
    id,
    userEmail: email,
    userHash,
    podcastKey,
    podcastTitle: input.podcastTitle,
    episodeId: input.episodeId,
    episodeTitle: input.episodeTitle,
    ...(input.artworkUrl ? { artworkUrl: input.artworkUrl } : {}),
    timestampMs,
    bucketSec,
    ...(input.segmentText ? { segmentText: input.segmentText.slice(0, 600) } : {}),
    attribute: input.attribute,
    kind: input.attribute === "Unpack" ? "unpack" : "bookmark",
    ...(input.note ? { note: input.note.trim() } : {}),
    ...(input.question ? { question: input.question.trim() } : {}),
    ...(input.response ? { response: input.response.trim() } : {}),
    ...(input.model ? { model: input.model } : {}),
    createdAt: now,
  };

  memoryBookmarks.set(record.id, record);

  try {
    const firestore = getDb();
    const batch = firestore.batch();

    // 1. Canonical top-level `bookmarks` collection referencing parent user & podcast
    const topRef = firestore.collection("bookmarks").doc(record.id);
    batch.set(topRef, record);

    // 2. Hierarchy A: User -> Podcast -> Bookmark
    const userDocRef = firestore.collection("users").doc(email);
    batch.set(
      userDocRef,
      {
        email,
        userHash,
        updatedAt: now,
      },
      { merge: true }
    );

    const userPodcastRef = userDocRef.collection("podcasts").doc(podcastKey);
    batch.set(
      userPodcastRef,
      {
        podcastKey,
        episodeId: record.episodeId,
        podcastTitle: record.podcastTitle,
        episodeTitle: record.episodeTitle,
        ...(record.artworkUrl ? { artworkUrl: record.artworkUrl } : {}),
        userEmail: email,
        userHash,
        lastBookmarkedAt: now,
        updatedAt: now,
      },
      { merge: true }
    );

    const userBookmarkRef = userPodcastRef.collection("bookmarks").doc(record.id);
    batch.set(userBookmarkRef, record);

    // 3. Hierarchy B: Podcast -> Bookmark (enables viewing highly bookmarked locations)
    const podcastRootRef = firestore.collection("podcast_bookmarks").doc(podcastKey);
    batch.set(
      podcastRootRef,
      {
        podcastKey,
        episodeId: record.episodeId,
        podcastTitle: record.podcastTitle,
        episodeTitle: record.episodeTitle,
        ...(record.artworkUrl ? { artworkUrl: record.artworkUrl } : {}),
        updatedAt: now,
      },
      { merge: true }
    );

    const podcastBookmarkRef = podcastRootRef.collection("bookmarks").doc(record.id);
    batch.set(podcastBookmarkRef, {
      id: record.id,
      userHash,
      // Test-phase convenience; strip userEmail later to retain only userHash
      userEmail: email,
      podcastKey,
      episodeId: record.episodeId,
      podcastTitle: record.podcastTitle,
      episodeTitle: record.episodeTitle,
      timestampMs: record.timestampMs,
      bucketSec: record.bucketSec,
      attribute: record.attribute,
      kind: record.kind,
      ...(record.segmentText ? { segmentText: record.segmentText } : {}),
      createdAt: now,
    });

    await batch.commit();
  } catch (err) {
    console.warn("[bookmark-store] Firestore write failed (retained in memory):", err);
  }

  return record;
}

export async function listUserBookmarks(
  userEmail: string,
  episodeId?: string
): Promise<EpisodeBookmark[]> {
  const email = normalizeEmail(userEmail);
  try {
    const firestore = getDb();
    let docs: EpisodeBookmark[] = [];

    if (episodeId) {
      const podcastKey = buildPodcastKey(episodeId);
      const snap = await firestore
        .collection("users")
        .doc(email)
        .collection("podcasts")
        .doc(podcastKey)
        .collection("bookmarks")
        .get();
      docs = snap.docs.map((d) => d.data() as EpisodeBookmark);
    } else {
      const snap = await firestore
        .collection("bookmarks")
        .where("userEmail", "==", email)
        .get();
      docs = snap.docs.map((d) => d.data() as EpisodeBookmark);
    }

    // Merge with any in-memory writes not yet flushed
    const byId = new Map<string, EpisodeBookmark>();
    for (const d of docs) byId.set(d.id, d);
    for (const m of memoryBookmarks.values()) {
      if (m.userEmail === email && (!episodeId || m.episodeId === episodeId)) {
        byId.set(m.id, m);
      }
    }

    return Array.from(byId.values()).sort(
      (a, b) => a.timestampMs - b.timestampMs || a.createdAt.localeCompare(b.createdAt)
    );
  } catch (err) {
    console.warn("[bookmark-store] Firestore read failed, using in-memory cache:", err);
    return Array.from(memoryBookmarks.values())
      .filter((m) => m.userEmail === email && (!episodeId || m.episodeId === episodeId))
      .sort((a, b) => a.timestampMs - b.timestampMs || a.createdAt.localeCompare(b.createdAt));
  }
}

export async function listPodcastHotspots(episodeId: string): Promise<{
  bookmarks: EpisodeBookmark[];
  hotspots: PodcastHotspot[];
}> {
  const podcastKey = buildPodcastKey(episodeId);
  try {
    const snap = await getDb()
      .collection("podcast_bookmarks")
      .doc(podcastKey)
      .collection("bookmarks")
      .get();
    const bookmarks = snap.docs.map((d) => d.data() as EpisodeBookmark);
    return {
      bookmarks: bookmarks.sort((a, b) => a.timestampMs - b.timestampMs),
      hotspots: aggregatePodcastHotspots(bookmarks),
    };
  } catch (err) {
    console.warn("[bookmark-store] Failed to load podcast hotspots:", err);
    const local = Array.from(memoryBookmarks.values()).filter((m) => m.podcastKey === podcastKey);
    return {
      bookmarks: local.sort((a, b) => a.timestampMs - b.timestampMs),
      hotspots: aggregatePodcastHotspots(local),
    };
  }
}

export async function deleteBookmark(
  userEmail: string,
  bookmarkId: string,
  episodeId?: string
): Promise<boolean> {
  const email = normalizeEmail(userEmail);
  const existingMem = memoryBookmarks.get(bookmarkId);
  if (existingMem && existingMem.userEmail === email) {
    memoryBookmarks.delete(bookmarkId);
  }

  try {
    const firestore = getDb();
    let targetPodcastKey = episodeId ? buildPodcastKey(episodeId) : existingMem?.podcastKey;

    if (!targetPodcastKey) {
      const topSnap = await firestore.collection("bookmarks").doc(bookmarkId).get();
      if (topSnap.exists) {
        const data = topSnap.data() as EpisodeBookmark;
        if (data.userEmail !== email) return false;
        targetPodcastKey = data.podcastKey;
      }
    }

    const batch = firestore.batch();
    batch.delete(firestore.collection("bookmarks").doc(bookmarkId));
    if (targetPodcastKey) {
      batch.delete(
        firestore
          .collection("users")
          .doc(email)
          .collection("podcasts")
          .doc(targetPodcastKey)
          .collection("bookmarks")
          .doc(bookmarkId)
      );
      batch.delete(
        firestore
          .collection("podcast_bookmarks")
          .doc(targetPodcastKey)
          .collection("bookmarks")
          .doc(bookmarkId)
      );
    }
    await batch.commit();
    return true;
  } catch (err) {
    console.warn("[bookmark-store] Failed to delete bookmark in Firestore:", err);
    return Boolean(existingMem);
  }
}

export async function getSavedListeningSummary(
  userEmail: string,
  episodeId: string
): Promise<ListeningSummaryResult | null> {
  const email = normalizeEmail(userEmail);
  const podcastKey = buildPodcastKey(episodeId);
  const cached = memorySummaries.get(summaryKey(email, podcastKey));
  if (cached) return cached;

  try {
    const snap = await getDb()
      .collection("users")
      .doc(email)
      .collection("podcasts")
      .doc(podcastKey)
      .get();
    if (!snap.exists) return null;
    const data = snap.data() as { listeningSummary?: ListeningSummaryResult } | undefined;
    return data?.listeningSummary || null;
  } catch {
    return null;
  }
}

export async function saveListeningSummary(
  userEmail: string,
  episodeId: string,
  summary: ListeningSummaryResult
): Promise<void> {
  const email = normalizeEmail(userEmail);
  const podcastKey = buildPodcastKey(episodeId);
  memorySummaries.set(summaryKey(email, podcastKey), summary);

  try {
    await getDb()
      .collection("users")
      .doc(email)
      .collection("podcasts")
      .doc(podcastKey)
      .set(
        {
          podcastKey,
          episodeId,
          podcastTitle: summary.podcastTitle,
          episodeTitle: summary.episodeTitle,
          userEmail: email,
          userHash: hashUserId(email),
          listeningSummary: summary,
          updatedAt: summary.generatedAt,
        },
        { merge: true }
      );
  } catch (err) {
    console.warn("[bookmark-store] Failed to save listening summary:", err);
  }
}

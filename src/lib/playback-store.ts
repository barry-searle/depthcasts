import { Firestore } from "@google-cloud/firestore";
import { normalizeEmail } from "./admin-store";
import { recordDailyListeningSession } from "./listening-history-store";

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

export interface EpisodePlaybackProgress {
  episodeId: string;
  positionMs: number;
  furthestPositionMs?: number;
  durationMs?: number;
  playbackRate?: number;
  listenedSec?: number;
  firstListenedAt?: string;
  lastListenedAt?: string;
  completed?: boolean;
  completedAt?: string;
  updatedAt: string;
}

export interface QueuedEpisodeStub {
  id: string;
  guid?: string;
  title: string;
  podcastTitle: string;
  audioUrl: string;
  artworkUrl?: string;
  durationSec?: number;
  pubDate?: string;
}

export interface UserPlaybackState {
  lastEpisodeId?: string;
  nextUpOrder?: string[];
  nextUpItems?: QueuedEpisodeStub[];
  libraryEpisodeIds?: string[];
  playedEpisodeIds?: string[];
  totalListeningSec?: number;
  unpackCount?: number;
  transcriptAutoScroll?: boolean;
  progressByEpisode: Record<string, EpisodePlaybackProgress>;
  updatedAt: string;
}

function playbackDocRef(email: string) {
  return getDb()
    .collection("users")
    .doc(normalizeEmail(email))
    .collection("sync")
    .doc("playback");
}

export async function getUserPlaybackState(email: string): Promise<UserPlaybackState> {
  try {
    const snap = await playbackDocRef(email).get();
    if (!snap.exists) {
      return {
        progressByEpisode: {},
        totalListeningSec: 0,
        unpackCount: 0,
        playedEpisodeIds: [],
        updatedAt: new Date(0).toISOString(),
      };
    }
    const data = snap.data() as Partial<UserPlaybackState> | undefined;
    return {
      lastEpisodeId: data?.lastEpisodeId,
      nextUpOrder: Array.isArray(data?.nextUpOrder) ? data.nextUpOrder : undefined,
      nextUpItems: Array.isArray(data?.nextUpItems) ? data.nextUpItems : undefined,
      libraryEpisodeIds: Array.isArray(data?.libraryEpisodeIds)
        ? data.libraryEpisodeIds
        : undefined,
      playedEpisodeIds: Array.isArray(data?.playedEpisodeIds) ? data.playedEpisodeIds : [],
      totalListeningSec:
        typeof data?.totalListeningSec === "number" && Number.isFinite(data.totalListeningSec)
          ? data.totalListeningSec
          : 0,
      unpackCount:
        typeof data?.unpackCount === "number" && Number.isFinite(data.unpackCount)
          ? data.unpackCount
          : 0,
      transcriptAutoScroll:
        typeof data?.transcriptAutoScroll === "boolean" ? data.transcriptAutoScroll : undefined,
      progressByEpisode:
        data?.progressByEpisode && typeof data.progressByEpisode === "object"
          ? data.progressByEpisode
          : {},
      updatedAt: data?.updatedAt || new Date().toISOString(),
    };
  } catch (err) {
    console.warn("[playback-store] Failed to read playback state:", err);
    return {
      progressByEpisode: {},
      totalListeningSec: 0,
      unpackCount: 0,
      playedEpisodeIds: [],
      updatedAt: new Date(0).toISOString(),
    };
  }
}

export async function updateUserPlaybackState(
  email: string,
  patch: {
    episodeId?: string;
    positionMs?: number;
    durationMs?: number;
    playbackRate?: number;
    lastEpisodeId?: string;
    nextUpOrder?: string[];
    nextUpItems?: QueuedEpisodeStub[];
    addLibraryEpisodeId?: string;
    removeLibraryEpisodeId?: string;
    markPlayedEpisodeId?: string;
    completed?: boolean;
    addListeningSec?: number;
    sessionDate?: string;
    sessionEnded?: boolean;
    podcastTitle?: string;
    episodeTitle?: string;
    incrementUnpackCount?: boolean;
    transcriptAutoScroll?: boolean;
  }
): Promise<UserPlaybackState> {
  const ref = playbackDocRef(email);
  const now = new Date().toISOString();
  const current = await getUserPlaybackState(email);

  const addedSec =
    typeof patch.addListeningSec === "number" && Number.isFinite(patch.addListeningSec)
      ? Math.max(0, Math.min(300, Math.round(patch.addListeningSec)))
      : 0;

  const nextProgress = { ...current.progressByEpisode };
  if (patch.episodeId) {
    const existingEp = current.progressByEpisode[patch.episodeId];
    const hasPos = typeof patch.positionMs === "number" && Number.isFinite(patch.positionMs);
    if (hasPos || addedSec > 0 || patch.completed || patch.markPlayedEpisodeId === patch.episodeId || patch.sessionEnded) {
      const nextPosMs = hasPos
        ? Math.max(0, Math.round(patch.positionMs!))
        : existingEp?.positionMs || 0;
      const nextFurthestMs = Math.max(
        existingEp?.furthestPositionMs || 0,
        existingEp?.positionMs || 0,
        nextPosMs
      );
      nextProgress[patch.episodeId] = {
        ...existingEp,
        episodeId: patch.episodeId,
        positionMs: nextPosMs,
        furthestPositionMs: nextFurthestMs,
        ...(typeof patch.durationMs === "number" && patch.durationMs > 0
          ? { durationMs: Math.round(patch.durationMs) }
          : existingEp?.durationMs
            ? { durationMs: existingEp.durationMs }
            : {}),
        ...(typeof patch.playbackRate === "number" && patch.playbackRate > 0
          ? { playbackRate: patch.playbackRate }
          : existingEp?.playbackRate
            ? { playbackRate: existingEp.playbackRate }
            : {}),
        listenedSec: (existingEp?.listenedSec || 0) + addedSec,
        firstListenedAt: existingEp?.firstListenedAt || now,
        lastListenedAt: now,
        ...(patch.completed === true || patch.markPlayedEpisodeId === patch.episodeId
          ? { completed: true, completedAt: existingEp?.completedAt || now }
          : patch.completed === false
            ? { completed: false }
            : {}),
        updatedAt: now,
      };
    }
  }

  // Track user's personal episode library IDs
  const librarySet = new Set<string>(current.libraryEpisodeIds || []);
  if (patch.addLibraryEpisodeId) librarySet.add(patch.addLibraryEpisodeId);
  if (patch.episodeId) librarySet.add(patch.episodeId);
  if (Array.isArray(patch.nextUpOrder)) {
    for (const id of patch.nextUpOrder) librarySet.add(id);
  }
  if (patch.removeLibraryEpisodeId) librarySet.delete(patch.removeLibraryEpisodeId);

  const playedSet = new Set<string>(current.playedEpisodeIds || []);
  if (patch.markPlayedEpisodeId) playedSet.add(patch.markPlayedEpisodeId);
  if (patch.completed === true && patch.episodeId) playedSet.add(patch.episodeId);
  if (patch.completed === false && patch.episodeId) playedSet.delete(patch.episodeId);

  // Guarantee completed episodes are always scrubbed from both nextUpOrder and nextUpItems
  const completedEpisodeId =
    patch.markPlayedEpisodeId || (patch.completed === true ? patch.episodeId : undefined);

  let resolvedNextUpOrder = Array.isArray(patch.nextUpOrder)
    ? [...patch.nextUpOrder]
    : current.nextUpOrder
      ? [...current.nextUpOrder]
      : undefined;
  let resolvedNextUpItems = Array.isArray(patch.nextUpItems)
    ? [...patch.nextUpItems]
    : current.nextUpItems
      ? [...current.nextUpItems]
      : undefined;

  if (completedEpisodeId) {
    if (resolvedNextUpOrder) {
      resolvedNextUpOrder = resolvedNextUpOrder.filter((id) => id !== completedEpisodeId);
    }
    if (resolvedNextUpItems) {
      resolvedNextUpItems = resolvedNextUpItems.filter((item) => item.id !== completedEpisodeId);
    }
  }

  // If nextUpOrder was updated without nextUpItems (e.g. from Android), keep nextUpItems aligned
  if (Array.isArray(patch.nextUpOrder) && !Array.isArray(patch.nextUpItems) && resolvedNextUpItems) {
    const allowedIds = new Set(resolvedNextUpOrder || []);
    const byStubId = new Map(resolvedNextUpItems.map((item) => [item.id, item]));
    resolvedNextUpItems = (resolvedNextUpOrder || [])
      .filter((id) => allowedIds.has(id))
      .map((id) => byStubId.get(id))
      .filter((item): item is QueuedEpisodeStub => Boolean(item));
  }

  const nextState: UserPlaybackState = {
    lastEpisodeId: patch.lastEpisodeId || patch.episodeId || current.lastEpisodeId,
    nextUpOrder: resolvedNextUpOrder,
    nextUpItems: resolvedNextUpItems,
    libraryEpisodeIds: librarySet.size > 0 ? Array.from(librarySet) : current.libraryEpisodeIds,
    playedEpisodeIds: Array.from(playedSet),
    totalListeningSec: (current.totalListeningSec || 0) + addedSec,
    unpackCount: (current.unpackCount || 0) + (patch.incrementUnpackCount ? 1 : 0),
    ...(typeof patch.transcriptAutoScroll === "boolean"
      ? { transcriptAutoScroll: patch.transcriptAutoScroll }
      : typeof current.transcriptAutoScroll === "boolean"
        ? { transcriptAutoScroll: current.transcriptAutoScroll }
        : {}),
    progressByEpisode: nextProgress,
    updatedAt: now,
  };

  await ref.set(nextState, { merge: true });

  // Persist per-day listening minutes and furthest point reached in Firestore
  // under `users/<email>/podcasts/<podcastKey>/daily_listening/<YYYY-MM-DD>`
  if (
    patch.episodeId &&
    (addedSec > 0 ||
      patch.sessionEnded ||
      patch.completed ||
      (typeof patch.positionMs === "number" && patch.positionMs > 0))
  ) {
    const epProgress = nextProgress[patch.episodeId];
    await recordDailyListeningSession({
      userEmail: email,
      episodeId: patch.episodeId,
      podcastTitle: patch.podcastTitle,
      episodeTitle: patch.episodeTitle,
      positionMs: epProgress?.furthestPositionMs || patch.positionMs,
      durationMs: patch.durationMs || epProgress?.durationMs,
      addedListeningSec: addedSec,
      sessionDate: patch.sessionDate,
      sessionEnded: Boolean(patch.sessionEnded || patch.completed),
    });
  }

  return nextState;
}

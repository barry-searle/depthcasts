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

export interface EpisodePlaybackProgress {
  episodeId: string;
  positionMs: number;
  durationMs?: number;
  playbackRate?: number;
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
    incrementUnpackCount?: boolean;
    transcriptAutoScroll?: boolean;
  }
): Promise<UserPlaybackState> {
  const ref = playbackDocRef(email);
  const now = new Date().toISOString();
  const current = await getUserPlaybackState(email);

  const nextProgress = { ...current.progressByEpisode };
  if (patch.episodeId && typeof patch.positionMs === "number" && Number.isFinite(patch.positionMs)) {
    nextProgress[patch.episodeId] = {
      episodeId: patch.episodeId,
      positionMs: Math.max(0, Math.round(patch.positionMs)),
      ...(typeof patch.durationMs === "number" && patch.durationMs > 0
        ? { durationMs: Math.round(patch.durationMs) }
        : {}),
      ...(typeof patch.playbackRate === "number" && patch.playbackRate > 0
        ? { playbackRate: patch.playbackRate }
        : {}),
      updatedAt: now,
    };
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
  if (patch.completed && patch.episodeId) playedSet.add(patch.episodeId);

  const addedSec =
    typeof patch.addListeningSec === "number" && Number.isFinite(patch.addListeningSec)
      ? Math.max(0, Math.min(300, Math.round(patch.addListeningSec)))
      : 0;

  const nextState: UserPlaybackState = {
    lastEpisodeId: patch.lastEpisodeId || patch.episodeId || current.lastEpisodeId,
    nextUpOrder: Array.isArray(patch.nextUpOrder) ? patch.nextUpOrder : current.nextUpOrder,
    nextUpItems: Array.isArray(patch.nextUpItems) ? patch.nextUpItems : current.nextUpItems,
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
  return nextState;
}

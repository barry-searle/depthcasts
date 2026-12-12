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
  completed?: boolean;
  playedAt?: string;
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
  playedEpisodeIds?: string[];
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
        updatedAt: new Date(0).toISOString(),
      };
    }
    const data = snap.data() as Partial<UserPlaybackState> | undefined;
    return {
      lastEpisodeId: data?.lastEpisodeId,
      nextUpOrder: Array.isArray(data?.nextUpOrder) ? data.nextUpOrder : undefined,
      nextUpItems: Array.isArray(data?.nextUpItems) ? data.nextUpItems : undefined,
      playedEpisodeIds: Array.isArray(data?.playedEpisodeIds) ? data.playedEpisodeIds : [],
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
    completed?: boolean;
    lastEpisodeId?: string;
    nextUpOrder?: string[];
    nextUpItems?: QueuedEpisodeStub[];
  }
): Promise<UserPlaybackState> {
  const ref = playbackDocRef(email);
  const now = new Date().toISOString();
  const current = await getUserPlaybackState(email);

  const nextProgress = { ...current.progressByEpisode };
  const playedSet = new Set(current.playedEpisodeIds || []);

  if (patch.episodeId) {
    const existing = nextProgress[patch.episodeId];
    const hasPos = typeof patch.positionMs === "number" && Number.isFinite(patch.positionMs);
    if (hasPos || typeof patch.completed === "boolean") {
      nextProgress[patch.episodeId] = {
        episodeId: patch.episodeId,
        positionMs: hasPos ? Math.max(0, Math.round(patch.positionMs!)) : existing?.positionMs || 0,
        ...(typeof patch.durationMs === "number" && patch.durationMs > 0
          ? { durationMs: Math.round(patch.durationMs) }
          : existing?.durationMs
            ? { durationMs: existing.durationMs }
            : {}),
        ...(typeof patch.playbackRate === "number" && patch.playbackRate > 0
          ? { playbackRate: patch.playbackRate }
          : existing?.playbackRate
            ? { playbackRate: existing.playbackRate }
            : {}),
        ...(typeof patch.completed === "boolean"
          ? {
              completed: patch.completed,
              ...(patch.completed ? { playedAt: now } : {}),
            }
          : existing?.completed !== undefined
            ? { completed: existing.completed, ...(existing.playedAt ? { playedAt: existing.playedAt } : {}) }
            : {}),
        updatedAt: now,
      };
    }

    if (patch.completed === true) {
      playedSet.add(patch.episodeId);
    } else if (patch.completed === false) {
      playedSet.delete(patch.episodeId);
    }
  }

  const nextState: UserPlaybackState = {
    lastEpisodeId: patch.lastEpisodeId || patch.episodeId || current.lastEpisodeId,
    nextUpOrder: Array.isArray(patch.nextUpOrder) ? patch.nextUpOrder : current.nextUpOrder,
    nextUpItems: Array.isArray(patch.nextUpItems) ? patch.nextUpItems : current.nextUpItems,
    playedEpisodeIds: Array.from(playedSet),
    progressByEpisode: nextProgress,
    updatedAt: now,
  };

  await ref.set(nextState, { merge: true });
  return nextState;
}

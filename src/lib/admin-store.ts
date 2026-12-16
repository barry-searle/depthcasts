import { DocumentReference, Firestore } from "@google-cloud/firestore";
import { Storage } from "@google-cloud/storage";
import type { CloudEpisodeMetadata } from "./cloud-transcript-store";
import { CLOUD_TTS_VOICES } from "./voice-settings";
import { hashUserId, purgeUserBookmarksFromMemory } from "./bookmark-store";
import { purgeUserListeningHistoryFromMemory } from "./listening-history-store";

const PROJECT_ID =
  process.env.GCP_PROJECT_ID?.trim() ||
  process.env.WHISPER_GCP_PROJECT?.trim() ||
  "intellicast-516918";

const BUCKET_NAME =
  process.env.GCS_TRANSCRIPTS_BUCKET?.trim() || "intellicast-transcripts-516918";

export const INITIAL_ADMIN_EMAIL = "barry.searle@gmail.com";

export type UserLevel = "admin" | "user";

export interface AdminUser {
  email: string;
  name?: string;
  level: UserLevel;
  createdAt: string;
  updatedAt: string;
  addedBy?: string;
}

export interface WhisperPoolConfig {
  mode: "cloud_run" | "local";
  accelerator: "cpu" | "gpu";
  localUrl: string;
  cloudRunUrl: string;
  cloudRunRegion: string;
  modelSize: "tiny.en" | "base.en" | "small.en" | "medium.en" | "large-v3";
  cpuCount: number;
  memoryGi: number;
  gpuType: string;
  gpuCount?: number;
  minInstances: number;
  maxInstances: number;
  concurrency: number;
  updatedAt: string;
  updatedBy?: string;
}

export interface VoiceSetupConfig {
  provider: "elevenlabs" | "google_cloud_tts" | "browser";
  defaultVoiceId: string;
  defaultSpeakingRate: number;
  enabledVoiceIds: string[];
  elevenLabsVoiceId?: string;
  elevenLabsModelId?: string;
  updatedAt: string;
  updatedBy?: string;
}

export const DEFAULT_VOICE_SETUP_CONFIG: VoiceSetupConfig = {
  provider: "elevenlabs",
  defaultVoiceId: "en-US-Chirp3-HD-Kore",
  defaultSpeakingRate: 1.05,
  enabledVoiceIds: CLOUD_TTS_VOICES.map((v) => v.id),
  elevenLabsVoiceId: process.env.ELEVENLABS_VOICE_ID?.trim() || "mpPrE1ME25aX3XKAfjCD",
  elevenLabsModelId: process.env.ELEVENLABS_MODEL_ID?.trim() || "eleven_flash_v2_5",
  updatedAt: new Date().toISOString(),
};

export interface GcsObjectInfo {
  name: string;
  bucket: string;
  gcsUri: string;
  sizeBytes: number;
  contentType?: string;
  updated?: string;
}

export const DEFAULT_WHISPER_POOL_CONFIG: WhisperPoolConfig = {
  mode: "cloud_run",
  accelerator: "cpu",
  localUrl: "http://localhost:8080",
  cloudRunUrl:
    process.env.WHISPER_SERVICE_URL?.trim() ||
    "https://intellicast-whisper-105501986583.us-central1.run.app",
  cloudRunRegion: "us-central1",
  modelSize: "base.en",
  cpuCount: 8,
  memoryGi: 8,
  gpuType: "nvidia-l4",
  gpuCount: 1,
  minInstances: 0,
  maxInstances: 3,
  concurrency: 2,
  updatedAt: new Date().toISOString(),
};

let db: Firestore | null = null;
let storage: Storage | null = null;

function getDb(): Firestore {
  if (!db) {
    db = new Firestore({ projectId: PROJECT_ID, ignoreUndefinedProperties: true });
  }
  return db;
}

function getStorage(): Storage {
  if (!storage) storage = new Storage({ projectId: PROJECT_ID });
  return storage;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Ensures the initial admin (barry.searle@gmail.com) exists in Firestore `users`.
 */
export async function ensureSeedAdmin(): Promise<void> {
  const email = normalizeEmail(INITIAL_ADMIN_EMAIL);
  const ref = getDb().collection("users").doc(email);
  const snap = await ref.get();
  if (!snap.exists) {
    const now = new Date().toISOString();
    const seed: AdminUser = {
      email,
      name: "Barry Searle",
      level: "admin",
      createdAt: now,
      updatedAt: now,
      addedBy: "system-seed",
    };
    await ref.set(seed);
  }
}

export async function getUserByEmail(email: string): Promise<AdminUser | null> {
  await ensureSeedAdmin();
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  const snap = await getDb().collection("users").doc(normalized).get();
  if (!snap.exists) return null;
  return snap.data() as AdminUser;
}

export async function listUsers(): Promise<AdminUser[]> {
  await ensureSeedAdmin();
  const snap = await getDb().collection("users").orderBy("createdAt", "asc").get();
  return snap.docs.map((d) => d.data() as AdminUser);
}

export async function upsertUser(params: {
  email: string;
  name?: string;
  level: UserLevel;
  addedBy?: string;
}): Promise<AdminUser> {
  const email = normalizeEmail(params.email);
  const ref = getDb().collection("users").doc(email);
  const existing = await ref.get();
  const now = new Date().toISOString();

  const record: AdminUser = {
    email,
    name: params.name?.trim() || (existing.exists ? (existing.data() as AdminUser).name : undefined),
    level: params.level,
    createdAt: existing.exists ? (existing.data() as AdminUser).createdAt : now,
    updatedAt: now,
    addedBy: params.addedBy || (existing.exists ? (existing.data() as AdminUser).addedBy : undefined),
  };

  await ref.set(record, { merge: true });
  return record;
}

export interface DeleteUserReport {
  email: string;
  deletedProfile: boolean;
  deletedPlaybackDocs: number;
  deletedFollowedPodcasts: number;
  deletedPodcastRecords: number;
  deletedBookmarks: number;
}

/**
 * Completely deletes a user and ALL of their data across Firestore:
 * - Profile document (`users/<email>`)
 * - Listening history, queue, library, stats (`users/<email>/sync/*`)
 * - Followed podcasts (`users/<email>/followed_podcasts/*`)
 * - User podcast records, cached summaries, and bookmarks (`users/<email>/podcasts/*`)
 * - Top-level `bookmarks` docs referencing this user (by email or deterministic userHash)
 * - Cross-user `podcast_bookmarks/<podcastKey>/bookmarks/<id>` entries created by this user
 * - In-memory bookmark/summary caches
 */
export async function deleteUser(email: string): Promise<DeleteUserReport> {
  const normalized = normalizeEmail(email);
  const userHash = hashUserId(normalized);
  const firestore = getDb();
  const userDocRef = firestore.collection("users").doc(normalized);

  // Gather counts and cross-collection bookmark references before recursive delete
  const [userSnap, syncSnap, followedSnap, userPodcastsSnap, topEmailBmsSnap, topHashBmsSnap] =
    await Promise.all([
      userDocRef.get(),
      userDocRef.collection("sync").get(),
      userDocRef.collection("followed_podcasts").get(),
      userDocRef.collection("podcasts").get(),
      firestore.collection("bookmarks").where("userEmail", "==", normalized).get(),
      firestore.collection("bookmarks").where("userHash", "==", userHash).get(),
    ]);

  // Collect every bookmark ID + podcastKey to delete from top-level `bookmarks` and `podcast_bookmarks`
  const bookmarkRefsToDelete = new Map<string, { id: string; podcastKey?: string }>();

  for (const doc of [...topEmailBmsSnap.docs, ...topHashBmsSnap.docs]) {
    const data = doc.data() as { podcastKey?: string } | undefined;
    bookmarkRefsToDelete.set(doc.id, { id: doc.id, podcastKey: data?.podcastKey });
  }

  // Also inspect nested `users/<email>/podcasts/<podcastKey>/bookmarks/*`
  for (const podDoc of userPodcastsSnap.docs) {
    const nestedSnap = await podDoc.ref.collection("bookmarks").get();
    for (const bmDoc of nestedSnap.docs) {
      if (!bookmarkRefsToDelete.has(bmDoc.id)) {
        bookmarkRefsToDelete.set(bmDoc.id, { id: bmDoc.id, podcastKey: podDoc.id });
      }
    }
  }

  // Delete top-level `bookmarks/<id>` and `podcast_bookmarks/<podcastKey>/bookmarks/<id>` in chunks of 400 ops
  const deleteTargets: DocumentReference[] = [];
  for (const bm of bookmarkRefsToDelete.values()) {
    deleteTargets.push(firestore.collection("bookmarks").doc(bm.id));
    if (bm.podcastKey) {
      deleteTargets.push(
        firestore
          .collection("podcast_bookmarks")
          .doc(bm.podcastKey)
          .collection("bookmarks")
          .doc(bm.id)
      );
    }
  }

  for (let i = 0; i < deleteTargets.length; i += 400) {
    const batch = firestore.batch();
    for (const ref of deleteTargets.slice(i, i + 400)) {
      batch.delete(ref);
    }
    await batch.commit();
  }

  // Recursively delete `users/<email>` and EVERY subcollection (`sync`, `followed_podcasts`, `podcasts/*/bookmarks`, etc.)
  await firestore.recursiveDelete(userDocRef);

  // Clear in-process bookmark, listening-history & summary caches
  purgeUserBookmarksFromMemory(normalized);
  purgeUserListeningHistoryFromMemory(normalized);

  return {
    email: normalized,
    deletedProfile: userSnap.exists,
    deletedPlaybackDocs: syncSnap.size,
    deletedFollowedPodcasts: followedSnap.size,
    deletedPodcastRecords: userPodcastsSnap.size,
    deletedBookmarks: bookmarkRefsToDelete.size,
  };
}

export async function getWhisperPoolConfig(): Promise<WhisperPoolConfig> {
  try {
    const snap = await getDb().collection("config").doc("whisper_pool").get();
    if (!snap.exists) return DEFAULT_WHISPER_POOL_CONFIG;
    return {
      ...DEFAULT_WHISPER_POOL_CONFIG,
      ...(snap.data() as Partial<WhisperPoolConfig>),
    };
  } catch {
    return DEFAULT_WHISPER_POOL_CONFIG;
  }
}

export async function saveWhisperPoolConfig(
  patch: Partial<WhisperPoolConfig>,
  updatedBy: string
): Promise<WhisperPoolConfig> {
  const current = await getWhisperPoolConfig();
  const next: WhisperPoolConfig = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
    updatedBy,
  };
  await getDb().collection("config").doc("whisper_pool").set(next, { merge: true });
  return next;
}

export async function getVoiceSetupConfig(): Promise<VoiceSetupConfig> {
  try {
    const snap = await getDb().collection("config").doc("voice_setup").get();
    if (!snap.exists) return DEFAULT_VOICE_SETUP_CONFIG;
    return {
      ...DEFAULT_VOICE_SETUP_CONFIG,
      ...(snap.data() as Partial<VoiceSetupConfig>),
    };
  } catch {
    return DEFAULT_VOICE_SETUP_CONFIG;
  }
}

export async function saveVoiceSetupConfig(
  patch: Partial<VoiceSetupConfig>,
  updatedBy: string
): Promise<VoiceSetupConfig> {
  const current = await getVoiceSetupConfig();
  const next: VoiceSetupConfig = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
    updatedBy,
  };
  await getDb().collection("config").doc("voice_setup").set(next, { merge: true });
  return next;
}

export async function listFirestoreEpisodes(): Promise<CloudEpisodeMetadata[]> {
  const snap = await getDb().collection("episodes").get();
  const rows = snap.docs.map((d) => d.data() as CloudEpisodeMetadata);
  return rows.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
}

export async function listGcsTranscripts(): Promise<GcsObjectInfo[]> {
  const [files] = await getStorage().bucket(BUCKET_NAME).getFiles({ prefix: "transcripts/" });
  return files
    .map((f) => ({
      name: f.name,
      bucket: BUCKET_NAME,
      gcsUri: `gs://${BUCKET_NAME}/${f.name}`,
      sizeBytes: Number(f.metadata.size || 0),
      contentType: f.metadata.contentType,
      updated: f.metadata.updated,
    }))
    .sort((a, b) => (b.updated || "").localeCompare(a.updated || ""));
}

export async function readGcsTranscript(objectPath: string): Promise<unknown> {
  if (!objectPath.startsWith("transcripts/") || objectPath.includes("..")) {
    throw new Error("Invalid transcript object path.");
  }
  const [buf] = await getStorage().bucket(BUCKET_NAME).file(objectPath).download();
  return JSON.parse(buf.toString("utf-8"));
}

import crypto from "crypto";
import { Firestore } from "@google-cloud/firestore";

const PROJECT_ID =
  process.env.GCP_PROJECT_ID?.trim() ||
  process.env.WHISPER_GCP_PROJECT?.trim() ||
  "intellicast-516918";

const COLLECTION = "followed_podcasts";

export interface FollowedPodcast {
  id: string;
  feedUrl: string;
  podcastTitle: string;
  author?: string;
  artworkUrl?: string;
  description?: string;
  autoTranscribe: boolean;
  seenGuids: string[];
  lastCheckedAt?: string;
  latestEpisodeTitle?: string;
  latestPubDate?: string;
  followedAt: string;
}

let db: Firestore | null = null;
function getDb(): Firestore {
  if (!db) {
    db = new Firestore({ projectId: PROJECT_ID, ignoreUndefinedProperties: true });
  }
  return db;
}

export function computeFeedId(feedUrl: string): string {
  return crypto
    .createHash("sha256")
    .update(feedUrl.trim().toLowerCase())
    .digest("hex")
    .slice(0, 24);
}

export async function listFollowedPodcasts(): Promise<FollowedPodcast[]> {
  try {
    const snap = await getDb().collection(COLLECTION).get();
    const list = snap.docs.map((d) => d.data() as FollowedPodcast);
    return list.sort((a, b) => (b.followedAt || "").localeCompare(a.followedAt || ""));
  } catch (err) {
    console.warn("[following-store] Failed to list followed podcasts:", err);
    return [];
  }
}

export async function getFollowedPodcast(id: string): Promise<FollowedPodcast | null> {
  const snap = await getDb().collection(COLLECTION).doc(id).get();
  if (!snap.exists) return null;
  return snap.data() as FollowedPodcast;
}

export async function saveFollowedPodcast(podcast: FollowedPodcast): Promise<FollowedPodcast> {
  // Keep seenGuids bounded to the most recent 200 GUIDs
  const trimmed: FollowedPodcast = {
    ...podcast,
    seenGuids: Array.from(new Set(podcast.seenGuids)).slice(0, 200),
  };
  await getDb().collection(COLLECTION).doc(trimmed.id).set(trimmed, { merge: true });
  return trimmed;
}

export async function deleteFollowedPodcast(id: string): Promise<void> {
  await getDb().collection(COLLECTION).doc(id).delete();
}

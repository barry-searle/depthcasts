import crypto from "crypto";
import { Firestore } from "@google-cloud/firestore";
import { INITIAL_ADMIN_EMAIL, normalizeEmail } from "./admin-store";

const PROJECT_ID =
  process.env.GCP_PROJECT_ID?.trim() ||
  process.env.WHISPER_GCP_PROJECT?.trim() ||
  "intellicast-516918";

const LEGACY_COLLECTION = "followed_podcasts";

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

function userFollowingCollection(userEmail: string) {
  return getDb()
    .collection("users")
    .doc(normalizeEmail(userEmail))
    .collection("followed_podcasts");
}

export function computeFeedId(feedUrl: string): string {
  return crypto
    .createHash("sha256")
    .update(feedUrl.trim().toLowerCase())
    .digest("hex")
    .slice(0, 24);
}

/**
 * Sorts followed shows in reverse chronological order by their most recent episode date
 * (`latestPubDate`), falling back to `followedAt` when a show has no episode date yet.
 */
export function sortFollowedShowsByLatestEpisode(list: FollowedPodcast[]): FollowedPodcast[] {
  return [...list].sort((a, b) => {
    const ta = a.latestPubDate ? Date.parse(a.latestPubDate) : Number.NaN;
    const tb = b.latestPubDate ? Date.parse(b.latestPubDate) : Number.NaN;
    const validA = Number.isFinite(ta);
    const validB = Number.isFinite(tb);
    if (validA && validB && tb !== ta) return tb - ta;
    if (validA && !validB) return -1;
    if (!validA && validB) return 1;
    return (b.followedAt || "").localeCompare(a.followedAt || "");
  });
}

/**
 * Lists followed podcasts strictly scoped to a single user.
 * For the initial admin only, performs a one-time migration from the legacy
 * top-level `followed_podcasts` collection if their user-scoped collection is empty.
 */
export async function listFollowedPodcasts(userEmail: string): Promise<FollowedPodcast[]> {
  const email = normalizeEmail(userEmail);
  if (!email) return [];
  try {
    const col = userFollowingCollection(email);
    const snap = await col.get();
    if (!snap.empty) {
      const list = snap.docs.map((d) => d.data() as FollowedPodcast);
      return sortFollowedShowsByLatestEpisode(list);
    }

    // One-time migration for initial admin only so existing subscriptions aren't lost
    if (email === normalizeEmail(INITIAL_ADMIN_EMAIL)) {
      const legacySnap = await getDb().collection(LEGACY_COLLECTION).get();
      if (!legacySnap.empty) {
        const migrated: FollowedPodcast[] = [];
        for (const doc of legacySnap.docs) {
          const data = doc.data() as FollowedPodcast;
          migrated.push(data);
          await col.doc(data.id || doc.id).set(data, { merge: true });
        }
        return sortFollowedShowsByLatestEpisode(migrated);
      }
    }

    return [];
  } catch (err) {
    console.warn("[following-store] Failed to list followed podcasts:", err);
    return [];
  }
}

export async function getFollowedPodcast(
  userEmail: string,
  id: string
): Promise<FollowedPodcast | null> {
  const email = normalizeEmail(userEmail);
  if (!email) return null;
  const snap = await userFollowingCollection(email).doc(id).get();
  if (!snap.exists) return null;
  return snap.data() as FollowedPodcast;
}

export async function saveFollowedPodcast(
  userEmail: string,
  podcast: FollowedPodcast
): Promise<FollowedPodcast> {
  const email = normalizeEmail(userEmail);
  // Keep seenGuids bounded to the most recent 200 GUIDs
  const trimmed: FollowedPodcast = {
    ...podcast,
    seenGuids: Array.from(new Set(podcast.seenGuids)).slice(0, 200),
  };
  await userFollowingCollection(email).doc(trimmed.id).set(trimmed, { merge: true });
  return trimmed;
}

export async function deleteFollowedPodcast(userEmail: string, id: string): Promise<void> {
  const email = normalizeEmail(userEmail);
  if (!email) return;
  await userFollowingCollection(email).doc(id).delete();
}

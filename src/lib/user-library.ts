import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  parseSignedSessionToken,
  requireUser,
} from "./admin-auth";
import { INITIAL_ADMIN_EMAIL, normalizeEmail } from "./admin-store";
import { listFollowedPodcasts } from "./following-store";
import { getUserPlaybackState } from "./playback-store";
import { SAMPLE_EPISODES } from "./sample-episodes";
import { episodeStore } from "./store";
import { EpisodeRecord } from "./types";

/**
 * Resolves the signed-in user's email inside a Route Handler.
 * Falls back to INITIAL_ADMIN_EMAIL only on unauthenticated localhost dev.
 */
export async function resolveRequestUserEmail(request: NextRequest): Promise<string | null> {
  const user = await requireUser(request);
  if (user?.email) return normalizeEmail(user.email);
  const host = request.headers.get("host") || "";
  if (!process.env.K_SERVICE && (host.startsWith("localhost") || host.startsWith("127.0.0.1"))) {
    return normalizeEmail(INITIAL_ADMIN_EMAIL);
  }
  return null;
}

/**
 * Resolves the signed-in user's email inside a Next.js Server Component.
 */
export async function resolveServerUserEmail(): Promise<string> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
    const session = parseSignedSessionToken(token);
    if (session?.email) return normalizeEmail(session.email);
  } catch {
    // ignore outside request context
  }
  return normalizeEmail(INITIAL_ADMIN_EMAIL);
}

/**
 * Returns ONLY the episodes belonging to this specific user's library/queue.
 *
 * - Brand-new users always start cleanly with a starter sample podcast (never
 *   another user's queue or library).
 * - The initial admin keeps their existing cloud episodes if they haven't built
 *   an explicit `libraryEpisodeIds` list yet.
 * - Shared Firestore/GCS transcripts are still reused transparently whenever any
 *   user adds an episode that was already transcribed.
 */
export async function getEpisodesForUser(userEmail: string): Promise<EpisodeRecord[]> {
  const email = normalizeEmail(userEmail);
  const [allCached, playbackState] = await Promise.all([
    episodeStore.listAll(),
    getUserPlaybackState(email),
  ]);

  const byId = new Map<string, EpisodeRecord>();
  for (const ep of SAMPLE_EPISODES) byId.set(ep.id, ep);
  for (const ep of allCached) byId.set(ep.id, ep);

  // Filter out the retired Ezra Klein placeholder stub so existing test users seamlessly get the real starter sample
  const RETIRED_SAMPLE_IDS = new Set(["ezra-klein-de089b05"]);
  const ownedIds = new Set<string>(
    [
      ...(playbackState.libraryEpisodeIds || []),
      ...(playbackState.nextUpOrder || []),
      ...(playbackState.lastEpisodeId ? [playbackState.lastEpisodeId] : []),
    ].filter((id) => !RETIRED_SAMPLE_IDS.has(id))
  );

  // If this is a brand-new non-admin user (or user with no saved episodes yet),
  // start them with the starter sample podcast only.
  if (ownedIds.size === 0) {
    if (email === normalizeEmail(INITIAL_ADMIN_EMAIL)) {
      const nonSamples = allCached.filter((e) => !e.isSample);
      return nonSamples.length > 0 ? nonSamples : [SAMPLE_EPISODES[0]];
    }
    return [SAMPLE_EPISODES[0]];
  }

  const stubById = new Map((playbackState.nextUpItems || []).map((s) => [s.id, s]));
  const result: EpisodeRecord[] = [];

  for (const id of ownedIds) {
    const existing = byId.get(id);
    if (existing) {
      result.push(existing);
      continue;
    }
    const stub = stubById.get(id);
    if (stub && stub.audioUrl) {
      result.push({
        id: stub.id,
        guid: stub.guid || stub.audioUrl,
        title: stub.title,
        podcastTitle: stub.podcastTitle,
        audioUrl: stub.audioUrl,
        artworkUrl: stub.artworkUrl,
        durationSec: stub.durationSec,
        pubDate: stub.pubDate,
        transcriptStatus: "whisper_required",
        segments: [],
        ingestedAt: new Date().toISOString(),
      });
    }
  }

  // Always ensure a user has at least the starter sample podcast if everything was deleted
  if (result.length === 0) {
    return [SAMPLE_EPISODES[0]];
  }

  return result;
}

/**
 * Returns the user's episodes along with whether they are a brand-new listener
 * (no followed podcasts, no queue, and no saved/played personal episodes yet)
 * so first-time logins land straight on the Discover page.
 */
export async function getUserLandingState(userEmail: string): Promise<{
  episodes: EpisodeRecord[];
  isNewUser: boolean;
}> {
  const email = normalizeEmail(userEmail);
  const [episodes, playbackState, followed] = await Promise.all([
    getEpisodesForUser(email),
    getUserPlaybackState(email),
    listFollowedPodcasts(email).catch(() => []),
  ]);

  const RETIRED_SAMPLE_IDS = new Set(["ezra-klein-de089b05"]);
  const ownedIds = [
    ...(playbackState.libraryEpisodeIds || []),
    ...(playbackState.nextUpOrder || []),
    ...(playbackState.lastEpisodeId ? [playbackState.lastEpisodeId] : []),
  ].filter((id) => !RETIRED_SAMPLE_IDS.has(id));

  const onlySamples = episodes.length > 0 && episodes.every((e) => Boolean(e.isSample));
  const isNewUser = ownedIds.length === 0 && followed.length === 0 && onlySamples;

  return { episodes, isNewUser };
}

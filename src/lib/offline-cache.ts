import { EpisodeRecord, TranscriptSegment } from "./types";

export const OFFLINE_AUDIO_CACHE_NAME = "depthcasts-offline-audio-v1";
const IDB_NAME = "depthcasts-offline-v1";
const IDB_VERSION = 1;
const STORE_EPISODES = "episodes";

export interface OfflineCachedEpisode {
  episodeId: string;
  guid: string;
  title: string;
  podcastTitle: string;
  audioUrl: string;
  artworkUrl?: string;
  description?: string;
  pubDate?: string;
  durationSec?: number;
  segments: TranscriptSegment[];
  cachedAt: string;
  audioCached: boolean;
  audioBytes?: number;
  pinned: boolean;
}

export interface OfflineStorageSummary {
  supported: boolean;
  persisted: boolean;
  usageBytes: number;
  quotaBytes: number;
  cachedEpisodes: OfflineCachedEpisode[];
  pinnedCount: number;
  audioCachedCount: number;
}

export interface OfflineCachePlan {
  toCacheIds: string[];
  toEvictIds: string[];
}

/**
 * Pure planner (unit-testable) for deciding which episodes to auto-precache
 * (active episode + next N Up Next episodes) and which unpinned episodes to evict.
 */
export function computeOfflineCachePlan(params: {
  activeEpisodeId?: string;
  upNextIds: string[];
  existingEntries: Array<{ episodeId: string; pinned: boolean }>;
  completedIds?: Set<string>;
  maxUpNextPrefetch?: number;
}): OfflineCachePlan {
  const maxPrefetch = params.maxUpNextPrefetch ?? 2;
  const completed = params.completedIds ?? new Set<string>();
  const targetOrder: string[] = [];

  if (params.activeEpisodeId && !completed.has(params.activeEpisodeId)) {
    targetOrder.push(params.activeEpisodeId);
  }
  let addedFromQueue = 0;
  for (const id of params.upNextIds) {
    if (addedFromQueue >= maxPrefetch) break;
    if (!id || completed.has(id)) continue;
    if (!targetOrder.includes(id)) {
      targetOrder.push(id);
      addedFromQueue += 1;
    }
  }

  const targetSet = new Set(targetOrder);
  const toEvictIds: string[] = [];

  for (const entry of params.existingEntries) {
    if (entry.pinned) continue; // Manual "Keep Offline" pin protects from eviction
    if (completed.has(entry.episodeId) || !targetSet.has(entry.episodeId)) {
      toEvictIds.push(entry.episodeId);
    }
  }

  return {
    toCacheIds: targetOrder,
    toEvictIds,
  };
}

function isBrowserStorageAvailable(): boolean {
  return typeof window !== "undefined" && typeof indexedDB !== "undefined";
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_EPISODES)) {
        db.createObjectStore(STORE_EPISODES, { keyPath: "episodeId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed to open IndexedDB"));
  });
}

async function idbGetAll(): Promise<OfflineCachedEpisode[]> {
  if (!isBrowserStorageAvailable()) return [];
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_EPISODES, "readonly");
    const store = tx.objectStore(STORE_EPISODES);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as OfflineCachedEpisode[]) || []);
    req.onerror = () => reject(req.error || new Error("Failed to read offline store"));
  });
}

async function idbGet(episodeId: string): Promise<OfflineCachedEpisode | null> {
  if (!isBrowserStorageAvailable()) return null;
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_EPISODES, "readonly");
    const store = tx.objectStore(STORE_EPISODES);
    const req = store.get(episodeId);
    req.onsuccess = () => resolve((req.result as OfflineCachedEpisode) || null);
    req.onerror = () => reject(req.error || new Error("Failed to read offline episode"));
  });
}

async function idbPut(entry: OfflineCachedEpisode): Promise<void> {
  if (!isBrowserStorageAvailable()) return;
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_EPISODES, "readwrite");
    const store = tx.objectStore(STORE_EPISODES);
    store.put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Failed to save offline episode"));
  });
}

async function idbDelete(episodeId: string): Promise<void> {
  if (!isBrowserStorageAvailable()) return;
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_EPISODES, "readwrite");
    const store = tx.objectStore(STORE_EPISODES);
    store.delete(episodeId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Failed to delete offline episode"));
  });
}

/**
 * Requests persistent browser storage so mobile OSes don't prematurely evict
 * cached podcast audio & transcripts.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return false;
  try {
    const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    if (already) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

async function cacheAudioUrl(audioUrl: string): Promise<{ cached: boolean; bytes?: number }> {
  if (typeof caches === "undefined" || !audioUrl) return { cached: false };
  try {
    const cache = await caches.open(OFFLINE_AUDIO_CACHE_NAME);
    const existing = await cache.match(audioUrl);
    if (existing) {
      const lenHeader = existing.headers.get("content-length");
      const bytes = lenHeader ? Number(lenHeader) : undefined;
      return { cached: true, bytes: Number.isFinite(bytes) ? bytes : undefined };
    }

    // Prefer CORS fetch so SW can serve Range (206) slices cleanly; fall back to no-cors opaque cache
    try {
      const res = await fetch(audioUrl, { mode: "cors", credentials: "omit" });
      if (res.ok) {
        const lenHeader = res.headers.get("content-length");
        const bytes = lenHeader ? Number(lenHeader) : undefined;
        await cache.put(audioUrl, res.clone());
        return { cached: true, bytes: Number.isFinite(bytes) ? bytes : undefined };
      }
    } catch {
      // Cross-origin CDN without CORS headers — fall back to opaque cache
    }

    const opaqueRes = await fetch(audioUrl, { mode: "no-cors" });
    if (opaqueRes && (opaqueRes.ok || opaqueRes.type === "opaque")) {
      await cache.put(audioUrl, opaqueRes.clone());
      return { cached: true };
    }
    return { cached: false };
  } catch {
    return { cached: false };
  }
}

async function evictAudioUrl(audioUrl: string): Promise<void> {
  if (typeof caches === "undefined" || !audioUrl) return;
  try {
    const cache = await caches.open(OFFLINE_AUDIO_CACHE_NAME);
    await cache.delete(audioUrl);
  } catch {
    // ignore
  }
}

/**
 * Caches both the structured transcript (IndexedDB) and audio file (Cache API) for an episode.
 */
export async function cacheEpisodeOffline(
  episode: EpisodeRecord,
  options?: { pinned?: boolean; includeAudio?: boolean }
): Promise<OfflineCachedEpisode | null> {
  if (!isBrowserStorageAvailable() || !episode?.id) return null;
  const existing = await idbGet(episode.id);
  const pinned = options?.pinned ?? existing?.pinned ?? false;
  const includeAudio = options?.includeAudio ?? true;

  let audioCached = existing?.audioCached ?? false;
  let audioBytes = existing?.audioBytes;

  if (includeAudio && episode.audioUrl && !audioCached) {
    const result = await cacheAudioUrl(episode.audioUrl);
    audioCached = result.cached;
    audioBytes = result.bytes ?? audioBytes;
  }

  const entry: OfflineCachedEpisode = {
    episodeId: episode.id,
    guid: episode.guid,
    title: episode.title,
    podcastTitle: episode.podcastTitle,
    audioUrl: episode.audioUrl,
    artworkUrl: episode.artworkUrl,
    description: episode.description,
    pubDate: episode.pubDate,
    durationSec: episode.durationSec,
    segments: episode.segments.length > 0 ? episode.segments : existing?.segments || [],
    cachedAt: new Date().toISOString(),
    audioCached,
    audioBytes,
    pinned,
  };

  await idbPut(entry);
  return entry;
}

/**
 * Toggles the manual "Keep Offline" pin for an episode.
 * Pinning caches both audio and structured transcript and protects from auto-eviction.
 */
export async function setEpisodeKeepOffline(
  episode: EpisodeRecord,
  pinned: boolean
): Promise<OfflineCachedEpisode | null> {
  if (!isBrowserStorageAvailable()) return null;
  if (pinned) {
    await requestPersistentStorage();
    return await cacheEpisodeOffline(episode, { pinned: true, includeAudio: true });
  }
  const existing = await idbGet(episode.id);
  if (!existing) return null;
  const updated: OfflineCachedEpisode = { ...existing, pinned: false };
  await idbPut(updated);
  return updated;
}

/**
 * Automatically evicts an unpinned completed episode from both Cache API and IndexedDB.
 */
export async function evictCompletedEpisodeIfUnpinned(episodeId: string): Promise<boolean> {
  if (!isBrowserStorageAvailable() || !episodeId) return false;
  const existing = await idbGet(episodeId);
  if (!existing || existing.pinned) return false;
  await evictAudioUrl(existing.audioUrl);
  await idbDelete(episodeId);
  return true;
}

/**
 * Syncs offline cache to pre-cache the active episode + next 2 episodes in Up Next,
 * and evicts unpinned completed or out-of-window episodes.
 */
export async function syncUpNextOfflineCache(params: {
  activeEpisode?: EpisodeRecord;
  upNextEpisodes: EpisodeRecord[];
  completedIds: Set<string>;
  maxUpNextPrefetch?: number;
}): Promise<OfflineStorageSummary> {
  if (!isBrowserStorageAvailable()) {
    return getOfflineStorageSummary();
  }

  const existingEntries = await idbGetAll();
  const plan = computeOfflineCachePlan({
    activeEpisodeId: params.activeEpisode?.id,
    upNextIds: params.upNextEpisodes.map((e) => e.id),
    existingEntries,
    completedIds: params.completedIds,
    maxUpNextPrefetch: params.maxUpNextPrefetch ?? 2,
  });

  // 1. Evict unpinned completed or out-of-window episodes first to free mobile quota
  const existingById = new Map(existingEntries.map((e) => [e.episodeId, e]));
  for (const id of plan.toEvictIds) {
    const entry = existingById.get(id);
    if (!entry || entry.pinned) continue;
    await evictAudioUrl(entry.audioUrl);
    await idbDelete(id);
  }

  // 2. Pre-cache active + next 1–2 episodes (audio + structured transcript)
  const epById = new Map<string, EpisodeRecord>();
  if (params.activeEpisode) epById.set(params.activeEpisode.id, params.activeEpisode);
  for (const ep of params.upNextEpisodes) epById.set(ep.id, ep);

  for (const id of plan.toCacheIds) {
    const ep = epById.get(id);
    if (!ep) continue;
    await cacheEpisodeOffline(ep, { includeAudio: true });
  }

  return await getOfflineStorageSummary();
}

/**
 * Clears all unpinned offline cache entries (audio + transcripts) while preserving
 * manually pinned "Keep Offline" episodes.
 */
export async function clearUnpinnedOfflineCache(): Promise<OfflineStorageSummary> {
  if (!isBrowserStorageAvailable()) return getOfflineStorageSummary();
  const all = await idbGetAll();
  for (const entry of all) {
    if (entry.pinned) continue;
    await evictAudioUrl(entry.audioUrl);
    await idbDelete(entry.episodeId);
  }
  return await getOfflineStorageSummary();
}

export async function getOfflineCachedEpisode(
  episodeId: string
): Promise<OfflineCachedEpisode | null> {
  try {
    return await idbGet(episodeId);
  } catch {
    return null;
  }
}

export async function getOfflineStorageSummary(): Promise<OfflineStorageSummary> {
  if (!isBrowserStorageAvailable()) {
    return {
      supported: false,
      persisted: false,
      usageBytes: 0,
      quotaBytes: 0,
      cachedEpisodes: [],
      pinnedCount: 0,
      audioCachedCount: 0,
    };
  }

  const [cachedEpisodes, persisted, estimate] = await Promise.all([
    idbGetAll().catch(() => [] as OfflineCachedEpisode[]),
    navigator.storage?.persisted ? navigator.storage.persisted().catch(() => false) : Promise.resolve(false),
    navigator.storage?.estimate
      ? navigator.storage.estimate().catch(() => ({ usage: 0, quota: 0 }))
      : Promise.resolve({ usage: 0, quota: 0 }),
  ]);

  return {
    supported: true,
    persisted,
    usageBytes: estimate.usage || 0,
    quotaBytes: estimate.quota || 0,
    cachedEpisodes,
    pinnedCount: cachedEpisodes.filter((e) => e.pinned).length,
    audioCachedCount: cachedEpisodes.filter((e) => e.audioCached).length,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

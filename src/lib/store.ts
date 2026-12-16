import crypto from "crypto";
import fs from "fs";
import path from "path";
import { EpisodeRecord, TranscriptSegment } from "./types";
import { SAMPLE_EPISODES } from "./sample-episodes";
import { listFirestoreEpisodes, readGcsTranscript } from "./admin-store";

export interface EpisodeRepository {
  getById(id: string): Promise<EpisodeRecord | null>;
  findMatching(candidate: {
    id?: string;
    guid?: string;
    podcastTitle?: string;
    title?: string;
  }): Promise<EpisodeRecord | null>;
  listAll(): Promise<EpisodeRecord[]>;
  save(episode: EpisodeRecord): Promise<EpisodeRecord>;
  delete(id: string): Promise<void>;
}

/**
 * Deterministic SHA-256 hash of guid (or audioUrl fallback) for episode deduplication.
 */
export function computeEpisodeId(guid?: string, audioUrl?: string): string {
  const key = (guid?.trim() || audioUrl?.trim() || "").toLowerCase();
  return crypto.createHash("sha256").update(key).digest("hex").slice(0, 24);
}

function normalizeTitleKey(podcastTitle?: string, title?: string): string {
  const norm = (s?: string) => (s || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!podcastTitle || !title) return "";
  return `${norm(podcastTitle)}::${norm(title)}`;
}

function isSameEpisode(
  a: { id?: string; guid?: string; podcastTitle?: string; title?: string },
  b: { id?: string; guid?: string; podcastTitle?: string; title?: string }
): boolean {
  if (a.id && b.id && a.id === b.id) return true;
  if (a.guid && b.guid && a.guid.trim().toLowerCase() === b.guid.trim().toLowerCase()) {
    return true;
  }
  const keyA = normalizeTitleKey(a.podcastTitle, a.title);
  const keyB = normalizeTitleKey(b.podcastTitle, b.title);
  return Boolean(keyA && keyB && keyA === keyB);
}

const STORE_FILE = path.join(process.cwd(), ".intellicast-store.json");
const DELETED_FILE = path.join(process.cwd(), ".intellicast-deleted.json");

/**
 * Local in-memory + JSON file repository with strict deduplication by
 * id, guid, and normalized (podcastTitle + episode title), plus persistent
 * tombstones so deleted sample or library episodes never come back.
 */
class LocalJsonEpisodeRepository implements EpisodeRepository {
  private cache: Map<string, EpisodeRecord> | null = null;
  private deletedIds: Set<string> | null = null;
  private cloudHydrated = false;
  private cloudHydrationPromise: Promise<void> | null = null;

  private async hydrateFromCloudIfNeeded(): Promise<void> {
    if (this.cloudHydrated) return;
    if (this.cloudHydrationPromise) return this.cloudHydrationPromise;

    this.cloudHydrationPromise = (async () => {
      try {
        const map = this.load();
        const deleted = this.loadDeletedIds();
        const cloudEpisodes = await listFirestoreEpisodes();
        if (cloudEpisodes.length === 0) return;

        // If we have real cloud episodes, remove default sample episodes on serverless cold start
        if (process.env.K_SERVICE) {
          for (const sample of SAMPLE_EPISODES) {
            map.delete(sample.id);
          }
        }

        await Promise.allSettled(
          cloudEpisodes.map(async (meta) => {
            const epId = meta.episodeId || computeEpisodeId(meta.guid, meta.audioUrl);
            if (deleted.has(epId)) return;
            const existing = this.findInMap(map, {
              id: epId,
              guid: meta.guid,
              podcastTitle: meta.podcastTitle,
              title: meta.title,
            });
            if (existing && existing.segments.length > 0) return;

            let segments: TranscriptSegment[] = [];
            try {
              if (meta.gcsObjectPath) {
                const parsed = (await readGcsTranscript(meta.gcsObjectPath)) as {
                  segments?: TranscriptSegment[];
                };
                if (Array.isArray(parsed?.segments)) {
                  segments = parsed.segments;
                }
              }
            } catch {
              // ignore individual GCS read failures
            }

            if (segments.length > 0) {
              this.mergeIntoMap(map, {
                id: epId,
                guid: meta.guid || meta.audioUrl,
                title: meta.title,
                podcastTitle: meta.podcastTitle,
                description: meta.description,
                pubDate: meta.pubDate,
                durationSec: meta.durationSec,
                artworkUrl: meta.artworkUrl,
                audioUrl: meta.audioUrl,
                transcriptStatus: "ready",
                transcriptSource: meta.transcriptSource || "firestore_gcs",
                titleHash: meta.titleHash,
                gcsTranscriptUri: meta.gcsUri,
                segments,
                ingestedAt: meta.updatedAt || new Date().toISOString(),
              });
            }
          })
        );
      } catch (err) {
        console.warn("[episodeStore] Cloud hydration skipped:", err);
      } finally {
        this.cloudHydrated = true;
      }
    })();

    return this.cloudHydrationPromise;
  }

  private loadDeletedIds(): Set<string> {
    if (this.deletedIds) return this.deletedIds;
    const set = new Set<string>();
    try {
      if (fs.existsSync(DELETED_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(DELETED_FILE, "utf-8"));
        if (Array.isArray(parsed)) {
          for (const id of parsed) {
            if (typeof id === "string") set.add(id);
          }
        }
      }
    } catch {
      // ignore
    }
    this.deletedIds = set;
    return set;
  }

  private persistDeletedIds(): void {
    if (!this.deletedIds) return;
    try {
      fs.writeFileSync(
        DELETED_FILE,
        JSON.stringify(Array.from(this.deletedIds), null, 2),
        "utf-8"
      );
    } catch {
      // ignore
    }
  }

  private findInMap(
    map: Map<string, EpisodeRecord>,
    candidate: { id?: string; guid?: string; podcastTitle?: string; title?: string }
  ): EpisodeRecord | null {
    if (candidate.id && map.has(candidate.id)) {
      return map.get(candidate.id)!;
    }
    for (const existing of map.values()) {
      if (isSameEpisode(existing, candidate)) {
        return existing;
      }
    }
    return null;
  }

  private mergeIntoMap(map: Map<string, EpisodeRecord>, incoming: EpisodeRecord): EpisodeRecord {
    const existing = this.findInMap(map, incoming);
    if (!existing) {
      map.set(incoming.id, incoming);
      return incoming;
    }

    // Keep the existing canonical id, preferring whichever has richer transcript data
    const useIncomingSegments =
      incoming.segments.length >= existing.segments.length && incoming.segments.length > 0;
    const merged: EpisodeRecord = {
      ...existing,
      ...incoming,
      id: existing.id,
      isSample: existing.isSample || incoming.isSample,
      segments: useIncomingSegments ? incoming.segments : existing.segments,
      transcriptStatus:
        (useIncomingSegments ? incoming.segments : existing.segments).length > 0
          ? "ready"
          : incoming.transcriptStatus,
      gcsTranscriptUri: incoming.gcsTranscriptUri || existing.gcsTranscriptUri,
      titleHash: incoming.titleHash || existing.titleHash,
    };

    if (incoming.id !== existing.id) {
      map.delete(incoming.id);
    }
    map.set(existing.id, merged);
    return merged;
  }

  private load(): Map<string, EpisodeRecord> {
    if (this.cache) return this.cache;

    const deleted = this.loadDeletedIds();
    const map = new Map<string, EpisodeRecord>();
    for (const ep of SAMPLE_EPISODES) {
      if (!deleted.has(ep.id)) {
        this.mergeIntoMap(map, ep);
      }
    }

    try {
      if (fs.existsSync(STORE_FILE)) {
        const raw = fs.readFileSync(STORE_FILE, "utf-8");
        const parsed = JSON.parse(raw) as EpisodeRecord[];
        if (Array.isArray(parsed)) {
          for (const ep of parsed) {
            if (ep && ep.id) {
              this.mergeIntoMap(map, ep);
            }
          }
        }
      }
    } catch {
      // Ignore corrupt local dev cache and fall back to memory + samples
    }

    this.cache = map;
    return map;
  }

  private persist(): void {
    if (!this.cache) return;
    try {
      const nonSamples = Array.from(this.cache.values()).filter((e) => !e.isSample);
      fs.writeFileSync(STORE_FILE, JSON.stringify(nonSamples, null, 2), "utf-8");
    } catch {
      // Safe fallback in read-only serverless environments
    }
  }

  async getById(id: string): Promise<EpisodeRecord | null> {
    await this.hydrateFromCloudIfNeeded();
    const map = this.load();
    return map.get(id) ?? SAMPLE_EPISODES.find((s) => s.id === id) ?? null;
  }

  async findMatching(candidate: {
    id?: string;
    guid?: string;
    podcastTitle?: string;
    title?: string;
  }): Promise<EpisodeRecord | null> {
    await this.hydrateFromCloudIfNeeded();
    const map = this.load();
    return (
      this.findInMap(map, candidate) ??
      SAMPLE_EPISODES.find((s) => isSameEpisode(s, candidate)) ??
      null
    );
  }

  async listAll(): Promise<EpisodeRecord[]> {
    await this.hydrateFromCloudIfNeeded();
    const map = this.load();
    return Array.from(map.values());
  }

  async save(episode: EpisodeRecord): Promise<EpisodeRecord> {
    const deleted = this.loadDeletedIds();
    if (deleted.has(episode.id)) {
      deleted.delete(episode.id);
      this.persistDeletedIds();
    }
    const map = this.load();
    const saved = this.mergeIntoMap(map, episode);
    this.persist();
    return saved;
  }

  async delete(id: string): Promise<void> {
    const deleted = this.loadDeletedIds();
    deleted.add(id);
    this.persistDeletedIds();
    const map = this.load();
    map.delete(id);
    this.persist();
  }
}

export const episodeStore: EpisodeRepository = new LocalJsonEpisodeRepository();

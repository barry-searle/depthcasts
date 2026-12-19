import crypto from "crypto";
import { Firestore } from "@google-cloud/firestore";
import { Storage } from "@google-cloud/storage";
import { EpisodeRecord, TranscriptSegment } from "./types";

const PROJECT_ID =
  process.env.GCP_PROJECT_ID?.trim() ||
  process.env.WHISPER_GCP_PROJECT?.trim() ||
  "intellicast-516918";

const BUCKET_NAME =
  process.env.GCS_TRANSCRIPTS_BUCKET?.trim() || "intellicast-transcripts-516918";

const COLLECTION_NAME = "episodes";

let firestoreInstance: Firestore | null = null;
let storageInstance: Storage | null = null;

function getFirestore(): Firestore {
  if (!firestoreInstance) {
    firestoreInstance = new Firestore({
      projectId: PROJECT_ID,
      ignoreUndefinedProperties: true,
    });
  }
  return firestoreInstance;
}

function getStorage(): Storage {
  if (!storageInstance) {
    storageInstance = new Storage({ projectId: PROJECT_ID });
  }
  return storageInstance;
}

/**
 * Deterministic SHA-256 hash of podcast title + episode title.
 * Used as the Firestore document key and GCS object key.
 */
export function computeTitleHash(podcastTitle: string, episodeTitle: string): string {
  const normPodcast = (podcastTitle || "").trim().toLowerCase().replace(/\s+/g, " ");
  const normEpisode = (episodeTitle || "").trim().toLowerCase().replace(/\s+/g, " ");
  return crypto
    .createHash("sha256")
    .update(`${normPodcast}::${normEpisode}`)
    .digest("hex");
}

export interface CloudEpisodeMetadata {
  titleHash: string;
  episodeId: string;
  guid: string;
  podcastTitle: string;
  title: string;
  description?: string;
  pubDate?: string;
  durationSec?: number;
  artworkUrl?: string;
  audioUrl: string;
  transcriptSource?: EpisodeRecord["transcriptSource"];
  segmentCount: number;
  gcsBucket: string;
  gcsObjectPath: string;
  gcsUri: string;
  updatedAt: string;
}

/**
 * Saves the full transcript JSON to Google Cloud Storage and writes ONLY
 * metadata + the GCS link (no full transcript text) to Firestore keyed by
 * SHA-256(podcastTitle :: episodeTitle).
 */
export async function saveEpisodeTranscriptToCloud(
  episode: EpisodeRecord
): Promise<{ titleHash: string; gcsUri: string } | null> {
  if (!episode.podcastTitle || !episode.title || episode.segments.length === 0) {
    return null;
  }

  const titleHash = computeTitleHash(episode.podcastTitle, episode.title);
  const gcsObjectPath = `transcripts/${titleHash}.json`;
  const gcsUri = `gs://${BUCKET_NAME}/${gcsObjectPath}`;

  try {
    // 1. Upload full transcript JSON to GCS
    const storage = getStorage();
    const file = storage.bucket(BUCKET_NAME).file(gcsObjectPath);
    const payload = JSON.stringify({
      titleHash,
      podcastTitle: episode.podcastTitle,
      title: episode.title,
      savedAt: new Date().toISOString(),
      segments: episode.segments,
    });
    await file.save(payload, {
      contentType: "application/json",
      resumable: false,
    });

    // 2. Write metadata + GCS link (NOT the full transcript text) to Firestore
    const db = getFirestore();
    const metadata: CloudEpisodeMetadata = {
      titleHash,
      episodeId: episode.id,
      guid: episode.guid,
      podcastTitle: episode.podcastTitle,
      title: episode.title,
      ...(episode.description ? { description: episode.description } : {}),
      ...(episode.pubDate ? { pubDate: episode.pubDate } : {}),
      ...(episode.durationSec !== undefined ? { durationSec: episode.durationSec } : {}),
      ...(episode.artworkUrl ? { artworkUrl: episode.artworkUrl } : {}),
      audioUrl: episode.audioUrl,
      transcriptSource: episode.transcriptSource,
      segmentCount: episode.segments.length,
      gcsBucket: BUCKET_NAME,
      gcsObjectPath,
      gcsUri,
      updatedAt: new Date().toISOString(),
    };

    await db.collection(COLLECTION_NAME).doc(titleHash).set(metadata, { merge: true });

    return { titleHash, gcsUri };
  } catch (err) {
    console.warn("[cloud-transcript-store] Failed to persist to Firestore/GCS:", err);
    return null;
  }
}

/**
 * Looks up an episode by SHA-256(podcastTitle :: episodeTitle) in Firestore.
 * If found, fetches the transcript JSON from GCS so no transcription is needed.
 */
export async function lookupEpisodeInCloud(
  podcastTitle: string,
  episodeTitle: string
): Promise<{
  metadata: CloudEpisodeMetadata;
  segments: TranscriptSegment[];
} | null> {
  if (!podcastTitle || !episodeTitle) return null;

  const titleHash = computeTitleHash(podcastTitle, episodeTitle);

  try {
    const db = getFirestore();
    const docSnap = await db.collection(COLLECTION_NAME).doc(titleHash).get();
    if (!docSnap.exists) return null;

    const metadata = docSnap.data() as CloudEpisodeMetadata | undefined;
    if (!metadata?.gcsBucket || !metadata?.gcsObjectPath) return null;

    const storage = getStorage();
    const [rawBuffer] = await storage
      .bucket(metadata.gcsBucket)
      .file(metadata.gcsObjectPath)
      .download();

    const parsed = JSON.parse(rawBuffer.toString("utf-8")) as {
      segments?: TranscriptSegment[];
    };
    const segments = Array.isArray(parsed.segments) ? parsed.segments : [];
    if (segments.length === 0) return null;

    return { metadata, segments };
  } catch (err) {
    console.warn("[cloud-transcript-store] Firestore/GCS lookup failed:", err);
    return null;
  }
}

/**
 * Saves an incremental transcription checkpoint to GCS so a stalled or failed
 * job can resume right where it stopped without re-transcribing earlier audio.
 */
export async function saveTranscriptionCheckpoint(
  episodeId: string,
  segments: TranscriptSegment[]
): Promise<{ checkpointSec: number; gcsPath: string } | null> {
  if (!episodeId || segments.length === 0) return null;
  const gcsPath = `checkpoints/${episodeId}.json`;
  const lastEndMs = segments[segments.length - 1]?.endMs || 0;
  const checkpointSec = Number((lastEndMs / 1000).toFixed(2));
  try {
    const storage = getStorage();
    await storage.bucket(BUCKET_NAME).file(gcsPath).save(
      JSON.stringify({
        episodeId,
        checkpointSec,
        segmentCount: segments.length,
        savedAt: new Date().toISOString(),
        segments,
      }),
      { contentType: "application/json", resumable: false }
    );
    return { checkpointSec, gcsPath };
  } catch (err) {
    console.warn("[cloud-transcript-store] Failed to save checkpoint:", err);
    return null;
  }
}

export async function loadTranscriptionCheckpoint(
  episodeId: string
): Promise<{ checkpointSec: number; segments: TranscriptSegment[] } | null> {
  if (!episodeId) return null;
  const gcsPath = `checkpoints/${episodeId}.json`;
  try {
    const storage = getStorage();
    const file = storage.bucket(BUCKET_NAME).file(gcsPath);
    const [exists] = await file.exists();
    if (!exists) return null;
    const [buf] = await file.download();
    const parsed = JSON.parse(buf.toString("utf-8")) as {
      checkpointSec?: number;
      segments?: TranscriptSegment[];
    };
    const segments = Array.isArray(parsed.segments) ? parsed.segments : [];
    if (segments.length === 0) return null;
    const lastEndMs = segments[segments.length - 1]?.endMs || 0;
    return {
      checkpointSec: parsed.checkpointSec ?? Number((lastEndMs / 1000).toFixed(2)),
      segments,
    };
  } catch {
    return null;
  }
}

export async function deleteTranscriptionCheckpoint(episodeId: string): Promise<void> {
  if (!episodeId) return;
  try {
    const storage = getStorage();
    await storage.bucket(BUCKET_NAME).file(`checkpoints/${episodeId}.json`).delete({
      ignoreNotFound: true,
    });
  } catch {
    // ignore cleanup failure
  }
}

/**
 * Upgrades the cached Firestore episode metadata with complete (untruncated) show notes
 * if the existing cached document exists.
 */
export async function updateCloudEpisodeDescription(
  podcastTitle: string,
  episodeTitle: string,
  description: string
): Promise<void> {
  if (!podcastTitle || !episodeTitle || !description.trim()) return;
  try {
    const titleHash = computeTitleHash(podcastTitle, episodeTitle);
    const db = getFirestore();
    const docRef = db.collection(COLLECTION_NAME).doc(titleHash);
    const snap = await docRef.get();
    if (!snap.exists) return;
    const existingDesc = (snap.data() as CloudEpisodeMetadata | undefined)?.description || "";
    if (description.trim().length > existingDesc.trim().length) {
      await docRef.set(
        { description: description.trim(), updatedAt: new Date().toISOString() },
        { merge: true }
      );
    }
  } catch (err) {
    console.warn("[cloud-transcript-store] Failed to update description:", err);
  }
}

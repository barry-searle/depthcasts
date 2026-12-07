export interface TranscriptSegment {
  startMs: number;
  endMs: number;
  speaker?: string;
  text: string;
}

export type TranscriptStatus =
  | "ready"
  | "happyscribe_pending"
  | "whisper_required"
  | "error";

export interface EpisodeRecord {
  id: string; // Deterministic SHA-256 hash of guid || audioUrl (or sample slug)
  guid: string;
  title: string;
  podcastTitle: string;
  description?: string;
  pubDate?: string;
  durationSec?: number;
  artworkUrl?: string;
  audioUrl: string;
  transcriptUrl?: string;
  transcriptStatus: TranscriptStatus;
  transcriptSource?:
    | "sample"
    | "vtt"
    | "srt"
    | "json"
    | "happyscribe_public"
    | "happyscribe_api"
    | "whisper"
    | "firestore_gcs"
    | "whisper_stub";
  titleHash?: string;
  gcsTranscriptUri?: string;
  happyScribeTranscriptionId?: string;
  happyScribePublicUrl?: string;
  whisperFallbackMessage?: string;
  segments: TranscriptSegment[];
  ingestedAt: string;
  isSample?: boolean;
}

export interface RssFeedEpisode {
  guid: string;
  title: string;
  description?: string;
  pubDate?: string;
  durationSec?: number;
  artworkUrl?: string;
  audioUrl: string;
  transcriptUrl?: string;
  transcriptType?: string;
}

export interface RssFeedResult {
  podcastTitle: string;
  podcastDescription?: string;
  artworkUrl?: string;
  feedUrl: string;
  episodes: RssFeedEpisode[];
}

export interface ArgueMessage {
  role: "user" | "assistant";
  content: string;
  timestampMs?: number;
}

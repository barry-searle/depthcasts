export type TranscriptBadgeState = "ready" | "transcribing" | "untranscribed";

export function deriveTranscriptBadgeState(params: {
  segmentCount?: number;
  transcriptStatus?: string;
  queueStatus?: "queued" | "transcribing" | "ready" | "error";
}): TranscriptBadgeState {
  if (
    (params.segmentCount && params.segmentCount > 0) ||
    params.transcriptStatus === "ready" ||
    params.queueStatus === "ready"
  ) {
    return "ready";
  }
  if (params.queueStatus === "transcribing" || params.queueStatus === "queued") {
    return "transcribing";
  }
  return "untranscribed";
}

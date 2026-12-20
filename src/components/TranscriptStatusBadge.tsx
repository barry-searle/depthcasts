"use client";

import React from "react";
import { CheckCircle2, Loader2, Sparkles } from "lucide-react";
import {
  TranscriptBadgeState,
  deriveTranscriptBadgeState,
} from "@/lib/transcript-status";

export { deriveTranscriptBadgeState };
export type { TranscriptBadgeState };

interface TranscriptStatusBadgeProps {
  state: TranscriptBadgeState;
  progressPct?: number;
  segmentCount?: number;
  onRequestTranscribe?: () => void;
  disabled?: boolean;
  compact?: boolean;
}

/**
 * First-class metadata badge shown on every episode row indicating whether an episode
 * is `Unpack Ready`, currently `Transcribing…`, or ready to `Transcribe`.
 */
export function TranscriptStatusBadge({
  state,
  progressPct,
  segmentCount,
  onRequestTranscribe,
  disabled = false,
  compact = false,
}: TranscriptStatusBadgeProps) {
  if (state === "ready") {
    return (
      <span
        title={
          segmentCount
            ? `Full transcript ready (${segmentCount} segments) — Unpack enabled`
            : "Full transcript ready — Unpack enabled"
        }
        className={`inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 font-semibold text-emerald-200 ${
          compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-0.5 text-[11px]"
        }`}
      >
        <CheckCircle2 className={compact ? "h-2.5 w-2.5 text-emerald-300" : "h-3 w-3 text-emerald-300"} />
        Unpack Ready
      </span>
    );
  }

  if (state === "transcribing") {
    const pctLabel =
      typeof progressPct === "number" && progressPct > 0 && progressPct < 100
        ? ` ${Math.round(progressPct)}%`
        : "";
    return (
      <span
        title="Transcribing via Cloud Run Whisper"
        className={`inline-flex items-center gap-1 rounded-full border border-indigo-400/35 bg-indigo-500/15 font-semibold text-indigo-200 ${
          compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-0.5 text-[11px]"
        }`}
      >
        <Loader2 className={`${compact ? "h-2.5 w-2.5" : "h-3 w-3"} animate-spin`} />
        Transcribing…{pctLabel}
      </span>
    );
  }

  if (onRequestTranscribe) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          onRequestTranscribe();
        }}
        title="Queue for Cloud Run Whisper transcription (audio-hash deduplicated)"
        className={`inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/10 font-semibold text-amber-200 transition hover:border-amber-400/60 hover:bg-amber-500/20 disabled:opacity-50 ${
          compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-0.5 text-[11px]"
        }`}
      >
        <Sparkles className={compact ? "h-2.5 w-2.5" : "h-3 w-3"} />
        Transcribe
      </button>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 font-medium text-slate-300 ${
        compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-0.5 text-[11px]"
      }`}
    >
      <Sparkles className={compact ? "h-2.5 w-2.5 text-slate-400" : "h-3 w-3 text-slate-400"} />
      Transcribe
    </span>
  );
}

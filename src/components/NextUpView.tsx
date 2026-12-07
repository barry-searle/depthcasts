"use client";

import React from "react";
import {
  ListMusic,
  Play,
  Activity,
  Trash2,
  Loader2,
  CheckCircle2,
  Clock,
  AlertCircle,
  Plus,
  Cloud,
  RefreshCw,
} from "lucide-react";
import { EpisodeRecord } from "@/lib/types";
import { formatDurationSec } from "@/lib/time";

export interface QueueItem {
  episodeId: string;
  status: "queued" | "transcribing" | "ready" | "error";
  progressPct: number;
  statusMessage: string;
  error?: string;
  retryCount?: number;
}

interface NextUpViewProps {
  episodes: EpisodeRecord[];
  queue: QueueItem[];
  onAddToQueue: (episode: EpisodeRecord) => void;
  onRemoveFromQueue: (episodeId: string) => void;
  onDeleteFromLibrary?: (episodeId: string) => void;
  onClearQueue?: () => void;
  onRetryQueueItem: (episodeId: string) => void;
  onPlayEpisode: (episode: EpisodeRecord) => void;
  onOpenSentimentForEpisode: (episode: EpisodeRecord) => void;
}

export function NextUpView({
  episodes,
  queue,
  onAddToQueue,
  onRemoveFromQueue,
  onDeleteFromLibrary,
  onClearQueue,
  onRetryQueueItem,
  onPlayEpisode,
  onOpenSentimentForEpisode,
}: NextUpViewProps) {
  const queuedIds = new Set(queue.map((q) => q.episodeId));
  const availableToAdd = episodes.filter((e) => !queuedIds.has(e.id));

  return (
    <div className="space-y-6 pb-40">
      {/* Queue Header & Active Queue */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-indigo-300">
            <ListMusic className="h-4 w-4" />
            <span>Next Up Queue (Proactive Transcription)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-slate-300">
              {queue.length} queued
            </span>
            {queue.length > 0 && onClearQueue && (
              <button
                type="button"
                onClick={onClearQueue}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200"
              >
                <Trash2 className="h-3 w-3" />
                Clear All
              </button>
            )}
          </div>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Episodes added to Next Up are checked against Firestore + GCS first and proactively
          transcribed in the background. Sentiment Analysis is unlocked the moment transcription
          finishes.
        </p>

        {queue.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-white/15 bg-black/25 p-6 text-center">
            <ListMusic className="mx-auto h-7 w-7 text-slate-500" />
            <p className="mt-2 text-sm font-medium text-white">Your Next Up queue is empty</p>
            <p className="mt-1 text-xs text-slate-400">
              Add episodes below, or click <strong>+ Next Up</strong> on any episode in Feeds or
              Search to transcribe it ahead of time.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {queue.map((item) => {
              const ep = episodes.find((e) => e.id === item.episodeId);
              if (!ep) return null;
              const isReady = item.status === "ready" || ep.segments.length > 0;

              return (
                <div
                  key={item.episodeId}
                  className="rounded-xl border border-white/10 bg-black/35 p-3.5"
                >
                  <div className="flex items-start gap-3.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={ep.artworkUrl || "/icons/icon-192.png"}
                      alt={ep.podcastTitle}
                      className="h-14 w-14 shrink-0 rounded-xl object-cover shadow-md ring-1 ring-white/10"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-semibold tracking-wider text-indigo-300 uppercase">
                        {ep.podcastTitle}
                      </p>
                      <h3 className="truncate text-sm font-semibold text-white">{ep.title}</h3>

                      {/* Status Line */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                        {isReady ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Ready ({ep.segments.length} segments)
                          </span>
                        ) : item.status === "transcribing" ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-indigo-300">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            {item.statusMessage}
                          </span>
                        ) : item.status === "error" ? (
                          <span className="inline-flex items-center gap-1 text-rose-300">
                            <AlertCircle className="h-3.5 w-3.5" />
                            {item.error || "Transcription failed"}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <Clock className="h-3.5 w-3.5" />
                            Waiting in queue...
                          </span>
                        )}

                        {ep.gcsTranscriptUri && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] text-indigo-200">
                            <Cloud className="h-3 w-3" />
                            Firestore + GCS
                          </span>
                        )}
                      </div>

                      {item.status === "transcribing" && (
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full bg-indigo-400 transition-all duration-300"
                            style={{ width: `${Math.max(5, item.progressPct)}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.status === "error" && (
                        <button
                          type="button"
                          onClick={() => onRetryQueueItem(item.episodeId)}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-400/15 px-2.5 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/25"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Retry
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onPlayEpisode(ep)}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        Play
                      </button>

                      {isReady && (
                        <button
                          type="button"
                          onClick={() => onOpenSentimentForEpisode(ep)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
                        >
                          <Activity className="h-3.5 w-3.5" />
                          Sentiment
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onRemoveFromQueue(item.episodeId)}
                        aria-label={`Remove ${ep.title} from Next Up`}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Quick-add from Library */}
      {availableToAdd.length > 0 && (
        <section>
          <h2 className="mb-3 text-xs font-semibold tracking-wider text-slate-400 uppercase">
            Add from Your Library
          </h2>
          <div className="space-y-2">
            {availableToAdd.map((ep) => (
              <div
                key={ep.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.025] p-3"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={ep.artworkUrl || "/icons/icon-192.png"}
                  alt={ep.podcastTitle}
                  className="h-12 w-12 shrink-0 rounded-xl object-cover ring-1 ring-white/10"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-semibold text-indigo-300 uppercase">
                    {ep.podcastTitle}
                  </p>
                  <p className="truncate text-sm font-medium text-white">{ep.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {ep.segments.length > 0
                      ? `${ep.segments.length} segments ready`
                      : "Will transcribe proactively via Cloud Run Whisper"}
                    {ep.durationSec ? ` · ${formatDurationSec(ep.durationSec)}` : ""}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onAddToQueue(ep)}
                    className="inline-flex items-center gap-1 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Next Up
                  </button>

                  {onDeleteFromLibrary && (
                    <button
                      type="button"
                      onClick={() => onDeleteFromLibrary(ep.id)}
                      aria-label={`Delete ${ep.title} from library`}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

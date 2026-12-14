"use client";

import React, { useRef, useState } from "react";
import {
  ListMusic,
  Play,
  Pause,
  Activity,
  Trash2,
  Loader2,
  CheckCircle2,
  Clock,
  AlertCircle,
  Plus,
  Cloud,
  RefreshCw,
  GripVertical,
  ChevronUp,
  ChevronDown,
  History,
  Sparkles,
  Bookmark,
} from "lucide-react";
import { EpisodeRecord } from "@/lib/types";
import { formatDurationSec, formatTimeMs } from "@/lib/time";

export interface ListenedEpisodeEntry {
  episode: EpisodeRecord;
  lastListenedAt?: string;
  listenedSec?: number;
  questionCount: number;
  bookmarkCount: number;
  isPlayed: boolean;
}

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
  activeEpisode?: EpisodeRecord;
  isPlaying?: boolean;
  currentTimeMs?: number;
  durationMs?: number;
  onTogglePlay?: () => void;
  onOpenPlayer?: () => void;
  queue: QueueItem[];
  onAddToQueue: (episode: EpisodeRecord) => void;
  onRemoveFromQueue: (episodeId: string) => void;
  onReorderQueue: (fromIndex: number, toIndex: number) => void;
  onDeleteFromLibrary?: (episodeId: string) => void;
  onClearQueue?: () => void;
  onRetryQueueItem: (episodeId: string) => void;
  onPlayEpisode: (episode: EpisodeRecord) => void;
  onOpenSentimentForEpisode: (episode: EpisodeRecord) => void;
  listenedEpisodes?: ListenedEpisodeEntry[];
  onOpenListeningSummary?: (episode: EpisodeRecord) => void;
}

export function NextUpView({
  episodes,
  activeEpisode,
  isPlaying,
  currentTimeMs = 0,
  durationMs = 0,
  onTogglePlay,
  onOpenPlayer,
  queue,
  onAddToQueue,
  onRemoveFromQueue,
  onReorderQueue,
  onDeleteFromLibrary,
  onClearQueue,
  onRetryQueueItem,
  onPlayEpisode,
  onOpenSentimentForEpisode,
  listenedEpisodes = [],
  onOpenListeningSummary,
}: NextUpViewProps) {
  const queuedIds = new Set(queue.map((q) => q.episodeId));
  const availableToAdd = episodes.filter((e) => !queuedIds.has(e.id));

  // Unified pointer-event drag state (works on both desktop mouse & mobile touch)
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState<number>(0);
  const dragStartYRef = useRef<number>(0);
  const itemRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const handleDragStart = (index: number, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartYRef.current = e.clientY;
    setDragIndex(index);
    setOverIndex(index);
    setDragOffsetY(0);
  };

  const handleDragMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragIndex === null) return;
    e.preventDefault();
    setDragOffsetY(e.clientY - dragStartYRef.current);

    // Determine which row midpoint the pointer is currently over
    let target = dragIndex;
    for (let i = 0; i < queue.length; i++) {
      const el = itemRefs.current.get(i);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      if (e.clientY >= rect.top && e.clientY <= rect.bottom) {
        target = i;
        break;
      }
      if (i === 0 && e.clientY < midY) {
        target = 0;
        break;
      }
      if (i === queue.length - 1 && e.clientY > midY) {
        target = queue.length - 1;
        break;
      }
    }
    if (target !== overIndex) {
      setOverIndex(target);
    }
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragIndex === null) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
    if (overIndex !== null && overIndex !== dragIndex) {
      onReorderQueue(dragIndex, overIndex);
    }
    setDragIndex(null);
    setOverIndex(null);
    setDragOffsetY(0);
  };

  return (
    <div className="space-y-6 pb-40">
      {/* Now Playing Card */}
      {activeEpisode && (
        <section className="rounded-2xl border border-indigo-400/30 bg-indigo-500/10 p-4">
          <p className="text-[11px] font-semibold tracking-wider text-indigo-300 uppercase">
            Now Playing
          </p>
          <div className="mt-2.5 flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activeEpisode.artworkUrl || "/icons/icon-192.png"}
              alt={activeEpisode.podcastTitle}
              onClick={onOpenPlayer}
              className="h-14 w-14 shrink-0 cursor-pointer rounded-xl object-cover shadow-md ring-1 ring-white/15"
            />
            <button
              type="button"
              onClick={onOpenPlayer}
              className="min-w-0 flex-1 text-left"
            >
              <p className="truncate text-[11px] font-semibold text-indigo-200 uppercase">
                {activeEpisode.podcastTitle}
              </p>
              <h3 className="truncate text-sm font-bold text-white">{activeEpisode.title}</h3>
              <p className="mt-0.5 font-mono text-[11px] text-slate-300">
                {formatTimeMs(currentTimeMs)} / {formatTimeMs(durationMs)}
              </p>
            </button>
            {onTogglePlay && (
              <button
                type="button"
                onClick={onTogglePlay}
                title={isPlaying ? "Pause" : "Play"}
                aria-label={isPlaying ? "Pause" : "Play"}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-slate-950 shadow transition hover:bg-indigo-100"
              >
                {isPlaying ? (
                  <Pause className="h-5 w-5" />
                ) : (
                  <Play className="h-5 w-5 fill-current" />
                )}
              </button>
            )}
          </div>
        </section>
      )}

      {/* Queue Header & Active Queue */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-indigo-300">
            <ListMusic className="h-4 w-4" />
            <span>Next Up Queue (Playback &amp; Transcription Order)</span>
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
          Drag the handle on any episode to reorder. Episodes play automatically in this exact
          order and are transcribed top-to-bottom from this queue.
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
            {queue.map((item, idx) => {
              const ep = episodes.find((e) => e.id === item.episodeId);
              if (!ep) return null;
              const isReady = item.status === "ready" || ep.segments.length > 0;
              const isDragging = dragIndex === idx;
              const isDropTarget = dragIndex !== null && overIndex === idx && dragIndex !== idx;

              return (
                <div
                  key={item.episodeId}
                  ref={(el) => {
                    if (el) itemRefs.current.set(idx, el);
                    else itemRefs.current.delete(idx);
                  }}
                  style={
                    isDragging
                      ? {
                          transform: `translateY(${dragOffsetY}px) scale(1.015)`,
                          zIndex: 30,
                        }
                      : undefined
                  }
                  className={`relative rounded-xl border p-3.5 transition-colors ${
                    isDragging
                      ? "border-indigo-400 bg-[#151c2e] shadow-2xl shadow-indigo-500/25"
                      : isDropTarget
                        ? "border-sky-400/80 bg-indigo-500/10 ring-1 ring-sky-400/50"
                        : "border-white/10 bg-black/35"
                  }`}
                >
                  <div className="flex items-start gap-2.5 sm:gap-3.5">
                    {/* Drag Handle + Position Badge (Desktop & Mobile Touch) */}
                    <div className="flex shrink-0 flex-col items-center gap-1 pt-0.5">
                      <button
                        type="button"
                        onPointerDown={(e) => handleDragStart(idx, e)}
                        onPointerMove={handleDragMove}
                        onPointerUp={handleDragEnd}
                        onPointerCancel={handleDragEnd}
                        aria-label={`Drag to reorder ${ep.title}`}
                        title="Drag to reorder"
                        className="flex h-9 w-7 cursor-grab touch-none items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-400 transition hover:border-indigo-400/40 hover:bg-indigo-500/15 hover:text-indigo-200 active:cursor-grabbing"
                      >
                        <GripVertical className="h-4 w-4" />
                      </button>
                      <span className="font-mono text-[10px] font-semibold text-slate-500">
                        #{idx + 1}
                      </span>
                    </div>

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
                            Queued (#{idx + 1} in transcription order)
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

                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                      {/* Quick Up/Down nudge controls */}
                      <div className="hidden flex-col gap-0.5 sm:flex">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onReorderQueue(idx, idx - 1)}
                          aria-label={`Move ${ep.title} up`}
                          className="rounded border border-white/10 bg-white/5 p-0.5 text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-25"
                        >
                          <ChevronUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === queue.length - 1}
                          onClick={() => onReorderQueue(idx, idx + 1)}
                          aria-label={`Move ${ep.title} down`}
                          className="rounded border border-white/10 bg-white/5 p-0.5 text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-25"
                        >
                          <ChevronDown className="h-3 w-3" />
                        </button>
                      </div>

                      {item.status === "error" && (
                        <button
                          type="button"
                          onClick={() => onRetryQueueItem(item.episodeId)}
                          title="Retry transcription"
                          aria-label={`Retry ${ep.title}`}
                          className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-400/15 text-amber-200 transition hover:bg-amber-400/25"
                        >
                          <RefreshCw className="h-4 w-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onPlayEpisode(ep)}
                        title="Play episode"
                        aria-label={`Play ${ep.title}`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-indigo-500"
                      >
                        <Play className="h-4 w-4 fill-current" />
                      </button>

                      {isReady && (
                        <button
                          type="button"
                          onClick={() => onOpenSentimentForEpisode(ep)}
                          title="Sentiment analysis"
                          aria-label={`Sentiment for ${ep.title}`}
                          className="hidden h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 transition hover:bg-emerald-500/25 sm:flex"
                        >
                          <Activity className="h-4 w-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onRemoveFromQueue(item.episodeId)}
                        title="Remove from Up Next"
                        aria-label={`Remove ${ep.title} from Up Next`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-400/30 bg-rose-500/10 text-rose-200 transition hover:bg-rose-500/25"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Listened To Section with Listening Summary Button on the Right */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
            <History className="h-4 w-4" />
            <span>Listened To</span>
          </div>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-slate-300">
            {listenedEpisodes.length} episode{listenedEpisodes.length === 1 ? "" : "s"}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Review when you listened, your saved bookmarks &amp; Unpack Q&amp;As, and how your
          perspective evolved.
        </p>

        {listenedEpisodes.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-white/15 bg-black/25 p-5 text-center text-xs text-slate-400">
            Episodes you listen to, bookmark, or mark as played will appear here with a{" "}
            <strong>Listening Summary</strong>.
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {listenedEpisodes.map((entry) => {
              const { episode: ep } = entry;
              return (
                <div
                  key={ep.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/35 p-3 sm:flex-nowrap"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={ep.artworkUrl || "/icons/icon-192.png"}
                      alt={ep.podcastTitle}
                      onClick={() => onPlayEpisode(ep)}
                      className="h-12 w-12 shrink-0 cursor-pointer rounded-xl object-cover ring-1 ring-white/10"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-semibold tracking-wider text-indigo-300 uppercase">
                        {ep.podcastTitle}
                      </p>
                      <h3 className="truncate text-sm font-semibold text-white">{ep.title}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        {entry.isPlayed && (
                          <span className="inline-flex items-center gap-1 text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            Played
                          </span>
                        )}
                        {entry.listenedSec && entry.listenedSec > 0 ? (
                          <span>{formatDurationSec(entry.listenedSec)} listened</span>
                        ) : null}
                        {entry.bookmarkCount > 0 && (
                          <span className="inline-flex items-center gap-1 text-amber-200">
                            <Bookmark className="h-3 w-3" />
                            {entry.bookmarkCount}
                          </span>
                        )}
                        {entry.questionCount > 0 && (
                          <span className="inline-flex items-center gap-1 text-indigo-200">
                            <Sparkles className="h-3 w-3" />
                            {entry.questionCount} Q&amp;A
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {onOpenListeningSummary && (
                    <button
                      type="button"
                      onClick={() => onOpenListeningSummary(ep)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 py-2 text-xs font-semibold text-amber-100 transition hover:bg-amber-400/25"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                      Listening Summary
                    </button>
                  )}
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
                    title="Add to Up Next"
                    aria-label={`Add ${ep.title} to Up Next`}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-400/40 bg-indigo-500/15 text-indigo-200 transition hover:bg-indigo-500/25"
                  >
                    <Plus className="h-4 w-4" />
                  </button>

                  {onDeleteFromLibrary && (
                    <button
                      type="button"
                      onClick={() => onDeleteFromLibrary(ep.id)}
                      title="Delete from library"
                      aria-label={`Delete ${ep.title} from library`}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-400/30 bg-rose-500/10 text-rose-200 transition hover:bg-rose-500/25"
                    >
                      <Trash2 className="h-4 w-4" />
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

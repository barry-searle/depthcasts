"use client";

import React, { useRef, useState } from "react";
import {
  ListMusic,
  Play,
  Pause,
  Activity,
  Trash2,
  CheckCircle2,
  Clock,
  AlertCircle,
  Cloud,
  RefreshCw,
  GripVertical,
  ChevronUp,
  ChevronDown,
  History,
  Sparkles,
  Bookmark,
  ArrowUpToLine,
  ArrowDownToLine,
  Pin,
  PinOff,
  RotateCcw,
  HardDriveDownload,
  ExternalLink,
  Calendar,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
} from "lucide-react";
import { EpisodeRecord } from "@/lib/types";
import { formatEpisodePubDate } from "@/lib/rss-utils";
import { formatDurationSec, formatTimeMs } from "@/lib/time";
import {
  TranscriptStatusBadge,
  deriveTranscriptBadgeState,
} from "./TranscriptStatusBadge";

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
  onAddToQueue: (episode: EpisodeRecord, position?: "next" | "last") => void;
  onRemoveFromQueue: (episodeId: string) => void;
  onReorderQueue: (fromIndex: number, toIndex: number) => void;
  onSortQueueByDate?: (direction: "newest" | "oldest") => void;
  onDeleteFromLibrary?: (episodeId: string) => void;
  onClearQueue?: () => void;
  onRetryQueueItem: (episodeId: string) => void;
  onPlayEpisode: (episode: EpisodeRecord) => void;
  onUnpackEpisode?: (episode: EpisodeRecord) => void;
  onOpenSentimentForEpisode: (episode: EpisodeRecord) => void;
  listenedEpisodes?: ListenedEpisodeEntry[];
  onOpenListeningSummary?: (episode: EpisodeRecord) => void;
  onUndoCompleted?: (episode: EpisodeRecord) => void;
  onOpenFullHistory?: () => void;
  offlineCachedIds?: Set<string>;
  offlinePinnedIds?: Set<string>;
  onToggleKeepOffline?: (episode: EpisodeRecord) => void;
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
  onSortQueueByDate,
  onDeleteFromLibrary,
  onClearQueue,
  onRetryQueueItem,
  onPlayEpisode,
  onUnpackEpisode,
  onOpenSentimentForEpisode,
  listenedEpisodes = [],
  onOpenListeningSummary,
  onUndoCompleted,
  onOpenFullHistory,
  offlineCachedIds = new Set(),
  offlinePinnedIds = new Set(),
  onToggleKeepOffline,
}: NextUpViewProps) {
  const queuedIds = new Set(queue.map((q) => q.episodeId));
  const availableToAdd = episodes.filter((e) => !queuedIds.has(e.id));

  // Collapsible "Recently Finished" tray — compact/collapsed by default, capped at last 10 completed episodes
  const [recentlyFinishedOpen, setRecentlyFinishedOpen] = useState(false);
  const recentlyFinished = listenedEpisodes
    .filter((entry) => entry.isPlayed)
    .slice(0, 10);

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

  const handleHandleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowUp" && idx > 0) {
      e.preventDefault();
      onReorderQueue(idx, idx - 1);
    } else if (e.key === "ArrowDown" && idx < queue.length - 1) {
      e.preventDefault();
      onReorderQueue(idx, idx + 1);
    } else if (e.key === "Home" && idx > 0) {
      e.preventDefault();
      onReorderQueue(idx, 0);
    } else if (e.key === "End" && idx < queue.length - 1) {
      e.preventDefault();
      onReorderQueue(idx, queue.length - 1);
    }
  };

  return (
    <div className="space-y-5 pb-40">
      {/* Now Playing Summary Card */}
      {activeEpisode && (
        <section className="rounded-2xl border border-indigo-400/30 bg-indigo-500/10 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold tracking-wider text-indigo-300 uppercase">
              Now Playing
            </p>
            <TranscriptStatusBadge
              state={deriveTranscriptBadgeState({
                segmentCount: activeEpisode.segments.length,
                transcriptStatus: activeEpisode.transcriptStatus,
              })}
              segmentCount={activeEpisode.segments.length}
              compact
            />
          </div>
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
              <p className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-300">
                <span>
                  {formatTimeMs(currentTimeMs)} / {formatTimeMs(durationMs)}
                </span>
                {formatEpisodePubDate(activeEpisode.pubDate) && (
                  <span className="inline-flex items-center gap-1 font-sans text-slate-400">
                    <Calendar className="h-3 w-3 text-slate-500" />
                    {formatEpisodePubDate(activeEpisode.pubDate)}
                  </span>
                )}
              </p>
            </button>
            <div className="flex shrink-0 items-center gap-1.5">
              {onUnpackEpisode && (
                <button
                  type="button"
                  onClick={() => onUnpackEpisode(activeEpisode)}
                  className="inline-flex h-10 items-center gap-1 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 px-3 text-xs font-bold text-slate-950 shadow transition hover:brightness-110"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Unpack</span>
                </button>
              )}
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
          </div>
        </section>
      )}

      {/* Active Up Next Queue */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-indigo-300">
            <ListMusic className="h-4 w-4" />
            <span>Up Next Queue</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-slate-300">
              {queue.length} queued
            </span>
            {queue.length > 1 && onSortQueueByDate && (
              <>
                <button
                  type="button"
                  onClick={() => onSortQueueByDate("newest")}
                  title="Sort queue by published date (newest first)"
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-200 transition hover:bg-indigo-500/25 hover:text-white"
                >
                  <ArrowDownWideNarrow className="h-3 w-3" />
                  Newest
                </button>
                <button
                  type="button"
                  onClick={() => onSortQueueByDate("oldest")}
                  title="Sort queue by published date (oldest first)"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:border-indigo-400/35 hover:bg-indigo-500/15 hover:text-indigo-200"
                >
                  <ArrowUpNarrowWide className="h-3 w-3" />
                  Oldest
                </button>
              </>
            )}
            {queue.length > 0 && onClearQueue && (
              <button
                type="button"
                onClick={onClearQueue}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200"
              >
                <Trash2 className="h-3 w-3" />
                Clear Queue
              </button>
            )}
          </div>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Drag or use arrow keys to reorder. Episodes play in this exact order, transcribe
          top-to-bottom, and auto-cache offline for the next 2 episodes.
        </p>

        {queue.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-white/15 bg-black/25 p-6 text-center">
            <ListMusic className="mx-auto h-7 w-7 text-slate-500" />
            <p className="mt-2 text-sm font-medium text-white">Your Up Next queue is empty</p>
            <p className="mt-1 text-xs text-slate-400">
              Use <strong>Play Next</strong> or <strong>Play Last</strong> on any episode in
              Podcasts, Discover, or your library below.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {queue.map((item, idx) => {
              const ep = episodes.find((e) => e.id === item.episodeId);
              if (!ep) return null;
              const badgeState = deriveTranscriptBadgeState({
                segmentCount: ep.segments.length,
                transcriptStatus: ep.transcriptStatus,
                queueStatus: item.status,
              });
              const isReady = badgeState === "ready";
              const isDragging = dragIndex === idx;
              const isDropTarget = dragIndex !== null && overIndex === idx && dragIndex !== idx;
              const isPinned = offlinePinnedIds.has(ep.id);
              const isCached = offlineCachedIds.has(ep.id);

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
                    {/* Accessible Drag Handle (Pointer + Keyboard ArrowUp/ArrowDown) */}
                    <div className="flex shrink-0 flex-col items-center gap-1 pt-0.5">
                      <button
                        type="button"
                        onPointerDown={(e) => handleDragStart(idx, e)}
                        onPointerMove={handleDragMove}
                        onPointerUp={handleDragEnd}
                        onPointerCancel={handleDragEnd}
                        onKeyDown={(e) => handleHandleKeyDown(idx, e)}
                        aria-label={`Reorder ${ep.title}. Use Up or Down arrow keys or drag.`}
                        title="Drag or press ↑ / ↓ to reorder"
                        className="flex h-9 w-7 cursor-grab touch-none items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-400 transition hover:border-indigo-400/40 hover:bg-indigo-500/15 hover:text-indigo-200 focus:border-indigo-400 focus:outline-none active:cursor-grabbing"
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
                      onClick={() => onPlayEpisode(ep)}
                      className="h-14 w-14 shrink-0 cursor-pointer rounded-xl object-cover shadow-md ring-1 ring-white/10"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <p className="truncate text-[11px] font-semibold tracking-wider text-indigo-300 uppercase">
                          {ep.podcastTitle}
                        </p>
                        {formatEpisodePubDate(ep.pubDate) && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                            <Calendar className="h-3 w-3 text-slate-500" />
                            {formatEpisodePubDate(ep.pubDate)}
                          </span>
                        )}
                        {ep.durationSec ? (
                          <span className="text-[11px] text-slate-500">
                            · {formatDurationSec(ep.durationSec)}
                          </span>
                        ) : null}
                      </div>
                      <h3 className="truncate text-sm font-semibold text-white">{ep.title}</h3>

                      {/* First-Class Transcript & Offline Badges */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                        <TranscriptStatusBadge
                          state={badgeState}
                          progressPct={item.progressPct}
                          segmentCount={ep.segments.length}
                          compact
                        />

                        {item.status === "error" && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-rose-300">
                            <AlertCircle className="h-3 w-3" />
                            {item.error || "Transcription failed"}
                          </span>
                        )}

                        {isPinned ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                            <Pin className="h-2.5 w-2.5" />
                            Pinned Offline
                          </span>
                        ) : isCached ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-300">
                            <HardDriveDownload className="h-2.5 w-2.5 text-emerald-300" />
                            Cached Offline
                          </span>
                        ) : idx < 2 ? (
                          <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                            <Clock className="h-2.5 w-2.5" />
                            Auto-caching…
                          </span>
                        ) : null}

                        {ep.gcsTranscriptUri && (
                          <span className="hidden items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] text-indigo-200 sm:inline-flex">
                            <Cloud className="h-2.5 w-2.5" />
                            Cloud Cache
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

                      {/* Pocket Casts Quick Actions Row */}
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onPlayEpisode(ep)}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-500 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-400"
                        >
                          <Play className="h-3 w-3 fill-current" />
                          Play
                        </button>

                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => onReorderQueue(idx, 0)}
                            title="Move to top (Play Next)"
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-medium text-slate-200 transition hover:border-indigo-400/40 hover:bg-indigo-500/15 hover:text-white"
                          >
                            <ArrowUpToLine className="h-3 w-3" />
                            Play Next
                          </button>
                        )}

                        {idx < queue.length - 1 && (
                          <button
                            type="button"
                            onClick={() => onReorderQueue(idx, queue.length - 1)}
                            title="Move to end (Play Last)"
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-medium text-slate-200 transition hover:bg-white/10 hover:text-white"
                          >
                            <ArrowDownToLine className="h-3 w-3" />
                            Play Last
                          </button>
                        )}

                        {onToggleKeepOffline && (
                          <button
                            type="button"
                            onClick={() => onToggleKeepOffline(ep)}
                            title={
                              isPinned
                                ? "Unpin offline copy (allow auto-eviction)"
                                : "Pin audio & transcript to keep offline"
                            }
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                              isPinned
                                ? "border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
                                : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
                            }`}
                          >
                            {isPinned ? (
                              <>
                                <PinOff className="h-3 w-3" />
                                Unpin
                              </>
                            ) : (
                              <>
                                <Pin className="h-3 w-3" />
                                Keep Offline
                              </>
                            )}
                          </button>
                        )}

                        {isReady && onUnpackEpisode && (
                          <button
                            type="button"
                            onClick={() => onUnpackEpisode(ep)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/20"
                          >
                            <Sparkles className="h-3 w-3" />
                            Unpack
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Right: Up/Down nudge, Retry, Sentiment, Remove */}
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onReorderQueue(idx, idx - 1)}
                          aria-label={`Move ${ep.title} up`}
                          title="Move up"
                          className="rounded-lg border border-white/10 bg-white/5 p-1 text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-25"
                        >
                          <ChevronUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === queue.length - 1}
                          onClick={() => onReorderQueue(idx, idx + 1)}
                          aria-label={`Move ${ep.title} down`}
                          title="Move down"
                          className="rounded-lg border border-white/10 bg-white/5 p-1 text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-25"
                        >
                          <ChevronDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveFromQueue(item.episodeId)}
                          title="Remove from Queue"
                          aria-label={`Remove ${ep.title} from Up Next`}
                          className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-1 text-rose-200 transition hover:bg-rose-500/25"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        {item.status === "error" && (
                          <button
                            type="button"
                            onClick={() => onRetryQueueItem(item.episodeId)}
                            title="Retry transcription"
                            aria-label={`Retry ${ep.title}`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-400/15 text-amber-200 transition hover:bg-amber-400/25"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {isReady && (
                          <button
                            type="button"
                            onClick={() => onOpenSentimentForEpisode(ep)}
                            title="Sentiment analysis"
                            aria-label={`Sentiment for ${ep.title}`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 transition hover:bg-emerald-500/25"
                          >
                            <Activity className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Collapsible "Recently Finished" Tray (Last 10 Completed Episodes — Collapsed by Default) */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03]">
        <div className="flex items-center justify-between gap-2 px-4 py-3.5">
          <button
            type="button"
            onClick={() => setRecentlyFinishedOpen((v) => !v)}
            aria-expanded={recentlyFinishedOpen}
            className="flex flex-1 items-center justify-between gap-2 text-left"
          >
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-300">
              <History className="h-4 w-4" />
              Recently Finished
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                {recentlyFinished.length} / 10
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-slate-400">
              {recentlyFinishedOpen ? "Hide" : "Show"}
              <ChevronDown
                className={`h-4 w-4 transition-transform ${recentlyFinishedOpen ? "rotate-180" : ""}`}
              />
            </span>
          </button>

          {onOpenFullHistory && (
            <button
              type="button"
              onClick={onOpenFullHistory}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-indigo-200 transition hover:bg-white/10"
            >
              <span>All History</span>
              <ExternalLink className="h-3 w-3" />
            </button>
          )}
        </div>

        {recentlyFinishedOpen && (
          <div className="border-t border-white/10 px-4 py-3.5">
            {recentlyFinished.length === 0 ? (
              <p className="py-3 text-center text-xs text-slate-400">
                Completed episodes automatically move here from Up Next (up to the last 10) for
                one-tap Undo or Unpack review.
              </p>
            ) : (
              <div className="space-y-2">
                {recentlyFinished.map((entry) => {
                  const { episode: ep } = entry;
                  return (
                    <div
                      key={ep.id}
                      className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-black/35 p-2.5 sm:flex-nowrap"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={ep.artworkUrl || "/icons/icon-192.png"}
                          alt={ep.podcastTitle}
                          onClick={() => onPlayEpisode(ep)}
                          className="h-10 w-10 shrink-0 cursor-pointer rounded-lg object-cover ring-1 ring-white/10"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[10px] font-semibold text-indigo-300 uppercase">
                            {ep.podcastTitle}
                          </p>
                          <p className="truncate text-xs font-semibold text-white">{ep.title}</p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                            <span className="inline-flex items-center gap-0.5 text-emerald-300">
                              <CheckCircle2 className="h-2.5 w-2.5" />
                              Finished
                            </span>
                            {entry.listenedSec && entry.listenedSec > 0 ? (
                              <span>{formatDurationSec(entry.listenedSec)}</span>
                            ) : null}
                            {entry.bookmarkCount > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-amber-200">
                                <Bookmark className="h-2.5 w-2.5" />
                                {entry.bookmarkCount}
                              </span>
                            )}
                            {entry.questionCount > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-indigo-200">
                                <Sparkles className="h-2.5 w-2.5" />
                                {entry.questionCount} Unpacks
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {onUndoCompleted && (
                          <button
                            type="button"
                            onClick={() => onUndoCompleted(ep)}
                            title="Undo completed and restore to Up Next"
                            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/15 hover:text-white"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Undo
                          </button>
                        )}
                        {onUnpackEpisode && (
                          <button
                            type="button"
                            onClick={() => onUnpackEpisode(ep)}
                            title="Review & Unpack this episode"
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-400/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-100 transition hover:bg-amber-400/25"
                          >
                            <Sparkles className="h-3 w-3 text-amber-300" />
                            Unpack
                          </button>
                        )}
                        {onOpenListeningSummary && (
                          <button
                            type="button"
                            onClick={() => onOpenListeningSummary(ep)}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
                          >
                            Summary
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Quick-add from Library with Play Next / Play Last + Transcript Status Badges */}
      {availableToAdd.length > 0 && (
        <section>
          <h2 className="mb-3 text-xs font-semibold tracking-wider text-slate-400 uppercase">
            Add from Your Library
          </h2>
          <div className="space-y-2">
            {availableToAdd.map((ep) => {
              const badgeState = deriveTranscriptBadgeState({
                segmentCount: ep.segments.length,
                transcriptStatus: ep.transcriptStatus,
              });
              const isPinned = offlinePinnedIds.has(ep.id);
              return (
                <div
                  key={ep.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.025] p-3 sm:flex-nowrap"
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
                      <p className="truncate text-[11px] font-semibold text-indigo-300 uppercase">
                        {ep.podcastTitle}
                      </p>
                      <p className="truncate text-sm font-medium text-white">{ep.title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <TranscriptStatusBadge
                          state={badgeState}
                          segmentCount={ep.segments.length}
                          onRequestTranscribe={
                            badgeState === "untranscribed"
                              ? () => onAddToQueue(ep, "last")
                              : undefined
                          }
                          compact
                        />
                        {formatEpisodePubDate(ep.pubDate) && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                            <Calendar className="h-3 w-3 text-slate-500" />
                            {formatEpisodePubDate(ep.pubDate)}
                          </span>
                        )}
                        {ep.durationSec ? (
                          <span className="text-[11px] text-slate-400">
                            {formatDurationSec(ep.durationSec)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onAddToQueue(ep, "next")}
                      title="Play Next (insert at top of Up Next)"
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
                    >
                      <ArrowUpToLine className="h-3.5 w-3.5" />
                      Play Next
                    </button>

                    <button
                      type="button"
                      onClick={() => onAddToQueue(ep, "last")}
                      title="Play Last (append to end of Up Next)"
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/15"
                    >
                      <ArrowDownToLine className="h-3.5 w-3.5" />
                      Play Last
                    </button>

                    {onToggleKeepOffline && (
                      <button
                        type="button"
                        onClick={() => onToggleKeepOffline(ep)}
                        title={isPinned ? "Unpin offline copy" : "Keep Offline"}
                        className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                          isPinned
                            ? "border-sky-400/40 bg-sky-500/20 text-sky-200"
                            : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/15"
                        }`}
                      >
                        {isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                      </button>
                    )}

                    {onDeleteFromLibrary && (
                      <button
                        type="button"
                        onClick={() => onDeleteFromLibrary(ep.id)}
                        title="Delete from library"
                        aria-label={`Delete ${ep.title} from library`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-400/30 bg-rose-500/10 text-rose-200 transition hover:bg-rose-500/25"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

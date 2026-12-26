"use client";

import React, { useEffect } from "react";
import {
  ArrowDownToLine,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ArrowUpToLine,
  Calendar,
  ChevronDown,
  ChevronUp,
  ListMusic,
  Play,
  Trash2,
  X,
} from "lucide-react";
import { EpisodeRecord } from "@/lib/types";
import { formatEpisodePubDate } from "@/lib/rss-utils";
import type { QueueItem } from "./NextUpView";
import {
  TranscriptStatusBadge,
  deriveTranscriptBadgeState,
} from "./TranscriptStatusBadge";

interface UpNextDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  episodes: EpisodeRecord[];
  activeEpisode: EpisodeRecord;
  queue: QueueItem[];
  onPlayEpisode: (ep: EpisodeRecord) => void;
  onReorderQueue: (fromIndex: number, toIndex: number) => void;
  onSortQueueByDate?: (direction: "newest" | "oldest") => void;
  onRemoveFromQueue: (episodeId: string) => void;
  onOpenFullQueue: () => void;
}

/**
 * Pocket Casts-style slide-up / slide-over Up Next drawer accessible directly from Now Playing.
 */
export function UpNextDrawer({
  isOpen,
  onClose,
  episodes,
  activeEpisode,
  queue,
  onPlayEpisode,
  onReorderQueue,
  onSortQueueByDate,
  onRemoveFromQueue,
  onOpenFullQueue,
}: UpNextDrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Up Next Queue"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[82vh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/15 bg-slate-950 shadow-2xl sm:h-full sm:max-h-none sm:max-w-md sm:rounded-l-3xl sm:rounded-tr-none">
        <header className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2">
            <ListMusic className="h-4 w-4 text-indigo-300" />
            <h2 className="text-sm font-bold text-white">Up Next ({queue.length})</h2>
          </div>
          <div className="flex items-center gap-1.5">
            {queue.length > 1 && onSortQueueByDate && (
              <>
                <button
                  type="button"
                  onClick={() => onSortQueueByDate("newest")}
                  title="Sort queue newest first"
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-400/35 bg-indigo-500/15 px-2 py-1 text-[10px] font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
                >
                  <ArrowDownWideNarrow className="h-3 w-3" />
                  Newest
                </button>
                <button
                  type="button"
                  onClick={() => onSortQueueByDate("oldest")}
                  title="Sort queue oldest first"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-semibold text-slate-200 transition hover:bg-white/10"
                >
                  <ArrowUpNarrowWide className="h-3 w-3" />
                  Oldest
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFullQueue();
              }}
              className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-indigo-200 transition hover:bg-white/10"
            >
              Manage Queue
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Up Next drawer"
              className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-4">
          {/* Now Playing Row */}
          <div className="rounded-xl border border-indigo-400/35 bg-indigo-500/10 p-3">
            <p className="text-[10px] font-semibold tracking-wider text-indigo-300 uppercase">
              Now Playing
            </p>
            <div className="mt-1.5 flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeEpisode.artworkUrl || "/icons/icon-192.png"}
                alt={activeEpisode.podcastTitle}
                className="h-10 w-10 shrink-0 rounded-lg object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-white">{activeEpisode.title}</p>
                <p className="truncate text-[11px] text-slate-300">{activeEpisode.podcastTitle}</p>
              </div>
            </div>
          </div>

          {queue.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-6 text-center text-xs text-slate-400">
              No episodes queued up next. Add episodes from Discover or Following.
            </div>
          ) : (
            queue.map((item, idx) => {
              const ep = episodes.find((e) => e.id === item.episodeId);
              if (!ep) return null;
              const badgeState = deriveTranscriptBadgeState({
                segmentCount: ep.segments.length,
                transcriptStatus: ep.transcriptStatus,
                queueStatus: item.status,
              });
              return (
                <div
                  key={item.episodeId}
                  className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-2.5"
                >
                  <span className="w-5 text-center font-mono text-[10px] font-semibold text-slate-500">
                    {idx + 1}
                  </span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={ep.artworkUrl || "/icons/icon-192.png"}
                    alt={ep.podcastTitle}
                    className="h-10 w-10 shrink-0 rounded-lg object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-white">{ep.title}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[10px] text-slate-400">{ep.podcastTitle}</span>
                      {formatEpisodePubDate(ep.pubDate) && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400">
                          <Calendar className="h-2.5 w-2.5 text-slate-500" />
                          {formatEpisodePubDate(ep.pubDate)}
                        </span>
                      )}
                      <TranscriptStatusBadge
                        state={badgeState}
                        progressPct={item.progressPct}
                        segmentCount={ep.segments.length}
                        compact
                      />
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() => onReorderQueue(idx, 0)}
                        title="Play Next (move to top)"
                        aria-label={`Move ${ep.title} to Play Next`}
                        className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-indigo-500/20 hover:text-indigo-200"
                      >
                        <ArrowUpToLine className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {idx < queue.length - 1 && (
                      <button
                        type="button"
                        onClick={() => onReorderQueue(idx, queue.length - 1)}
                        title="Play Last (move to end)"
                        aria-label={`Move ${ep.title} to Play Last`}
                        className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                      >
                        <ArrowDownToLine className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <div className="flex flex-col gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onReorderQueue(idx, idx - 1)}
                        aria-label="Move up"
                        className="rounded border border-white/10 bg-white/5 p-0.5 text-slate-400 hover:text-white disabled:opacity-25"
                      >
                        <ChevronUp className="h-2.5 w-2.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === queue.length - 1}
                        onClick={() => onReorderQueue(idx, idx + 1)}
                        aria-label="Move down"
                        className="rounded border border-white/10 bg-white/5 p-0.5 text-slate-400 hover:text-white disabled:opacity-25"
                      >
                        <ChevronDown className="h-2.5 w-2.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onPlayEpisode(ep);
                        onClose();
                      }}
                      title="Play now"
                      aria-label={`Play ${ep.title}`}
                      className="rounded-lg bg-indigo-500/20 p-1.5 text-indigo-200 hover:bg-indigo-500 hover:text-white"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveFromQueue(item.episodeId)}
                      title="Remove from queue"
                      aria-label={`Remove ${ep.title}`}
                      className="rounded-lg border border-rose-400/25 bg-rose-500/10 p-1.5 text-rose-200 hover:bg-rose-500/25"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

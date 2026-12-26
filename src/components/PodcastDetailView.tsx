"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  BookmarkCheck,
  BookmarkMinus,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  ListPlus,
  Loader2,
  Play,
  Check,
  AlertCircle,
  Calendar,
  Maximize2,
  ArrowUpToLine,
  Download,
} from "lucide-react";
import { EpisodeRecord, RssFeedEpisode, RssFeedResult } from "@/lib/types";
import { formatDurationSec } from "@/lib/time";
import {
  FormattedShowNotes,
  ShowNotesModal,
  ShowNotesPopupData,
} from "./ShowNotesModal";
import type { QueueItem } from "./NextUpView";
import {
  TranscriptStatusBadge,
  deriveTranscriptBadgeState,
} from "./TranscriptStatusBadge";

export interface SelectedPodcastTarget {
  feedUrl: string;
  title: string;
  author?: string;
  artworkUrl?: string;
  followedId?: string;
  returnTab: "following" | "search";
}

interface PodcastDetailViewProps {
  podcast: SelectedPodcastTarget;
  isFollowed: boolean;
  autoDownload?: boolean;
  onToggleAutoDownload?: (nextValue: boolean) => Promise<void>;
  onFollow: () => Promise<void>;
  onUnfollow: () => Promise<void>;
  onBack: () => void;
  onSelectEpisode: (episode: EpisodeRecord) => void;
  onAddToQueue: (episode: EpisodeRecord, position?: "next" | "last") => void;
  libraryEpisodes?: EpisodeRecord[];
  queue?: QueueItem[];
  isEpisodeInQueue: (candidate: {
    id?: string;
    guid?: string;
    audioUrl?: string;
    podcastTitle?: string;
    title?: string;
  }) => boolean;
}

function formatPubDate(raw?: string): string | null {
  if (!raw) return null;
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) return raw;
  return new Date(ts).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function PodcastDetailView({
  podcast,
  isFollowed,
  autoDownload = false,
  onToggleAutoDownload,
  onFollow,
  onUnfollow,
  onBack,
  onSelectEpisode,
  onAddToQueue,
  libraryEpisodes = [],
  queue = [],
  isEpisodeInQueue,
}: PodcastDetailViewProps) {
  const [feed, setFeed] = useState<RssFeedResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingFollow, setTogglingFollow] = useState(false);
  const [ingestingGuid, setIngestingGuid] = useState<string | null>(null);
  const [expandedNotesGuids, setExpandedNotesGuids] = useState<Set<string>>(new Set());
  const [showPodcastAbout, setShowPodcastAbout] = useState(true);
  const [popupNotes, setPopupNotes] = useState<ShowNotesPopupData | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setFeed(null);
    setExpandedNotesGuids(new Set());

    (async () => {
      try {
        const res = await fetch("/api/rss", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ feedUrl: podcast.feedUrl }),
        });
        const data = (await res.json()) as RssFeedResult & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || "Could not load podcast episodes.");
        }
        if (active) setFeed(data);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load podcast feed.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [podcast.feedUrl]);

  const handleToggleFollow = async () => {
    setTogglingFollow(true);
    try {
      if (isFollowed) {
        await onUnfollow();
      } else {
        await onFollow();
      }
    } finally {
      setTogglingFollow(false);
    }
  };

  const toggleNotes = (guid: string) => {
    setExpandedNotesGuids((prev) => {
      const next = new Set(prev);
      if (next.has(guid)) next.delete(guid);
      else next.add(guid);
      return next;
    });
  };

  const ingestEpisode = async (ep: RssFeedEpisode, mode: "play" | "queue_next" | "queue_last") => {
    const key = ep.guid || ep.audioUrl;
    setIngestingGuid(key);
    try {
      const res = await fetch("/api/episodes/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guid: ep.guid,
          audioUrl: ep.audioUrl,
          transcriptUrl: ep.transcriptUrl,
          transcriptType: ep.transcriptType,
          title: ep.title,
          podcastTitle: feed?.podcastTitle || podcast.title,
          description: ep.description,
          pubDate: ep.pubDate,
          durationSec: ep.durationSec,
          artworkUrl: ep.artworkUrl || feed?.artworkUrl || podcast.artworkUrl,
        }),
      });
      const data = (await res.json()) as { episode?: EpisodeRecord; error?: string };
      if (!res.ok || !data.episode) {
        throw new Error(data.error || "Failed to load episode.");
      }
      if (mode === "queue_next") {
        onAddToQueue(data.episode, "next");
      } else if (mode === "queue_last") {
        onAddToQueue(data.episode, "last");
      } else {
        onSelectEpisode(data.episode);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load episode.");
    } finally {
      setIngestingGuid(null);
    }
  };

  const displayTitle = feed?.podcastTitle || podcast.title;
  const displayArt = feed?.artworkUrl || podcast.artworkUrl || "/icons/icon-512.png";
  const episodes = feed?.episodes || [];

  return (
    <div className="space-y-5 pb-44">
      {/* Top Action Bar: Back + Follow / Unfollow */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {podcast.returnTab === "following" ? "Back to Following" : "Back to Discover"}
        </button>

        <button
          type="button"
          disabled={togglingFollow}
          onClick={handleToggleFollow}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold transition disabled:opacity-50 ${
            isFollowed
              ? "border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
              : "border-indigo-400/50 bg-indigo-500 text-white shadow-md shadow-indigo-500/25 hover:bg-indigo-400"
          }`}
        >
          {togglingFollow ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : isFollowed ? (
            <BookmarkMinus className="h-3.5 w-3.5" />
          ) : (
            <BookmarkCheck className="h-3.5 w-3.5" />
          )}
          {isFollowed ? "Unfollow" : "Follow"}
        </button>
      </div>

      {/* Podcast Hero & Show Notes / About */}
      <section className="rounded-3xl border border-white/10 bg-gradient-to-br from-indigo-500/10 via-white/[0.03] to-transparent p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={displayArt}
            alt={displayTitle}
            className="h-24 w-24 shrink-0 rounded-2xl object-cover shadow-lg ring-1 ring-white/15 sm:h-28 sm:w-28"
          />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-white sm:text-xl">{displayTitle}</h2>
            {podcast.author && (
              <p className="mt-0.5 text-xs font-medium text-indigo-300">{podcast.author}</p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-medium text-slate-200">
                {loading ? "Loading episodes…" : `${episodes.length} episodes`}
              </span>
              {isFollowed && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-300">
                  <Check className="h-3 w-3" />
                  Following
                </span>
              )}
              {isFollowed && onToggleAutoDownload && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 font-medium text-slate-200 transition hover:border-emerald-400/40">
                  <input
                    type="checkbox"
                    checked={autoDownload}
                    onChange={(e) => void onToggleAutoDownload(e.target.checked)}
                    className="accent-indigo-500"
                  />
                  <Download className="h-3 w-3 text-emerald-400" />
                  Auto-download new episodes → Up Next
                </label>
              )}
            </div>

            {feed?.podcastDescription && (
              <div className="mt-3">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowPodcastAbout((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-300 hover:text-indigo-200"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    About Show
                    {showPodcastAbout ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPopupNotes({
                        title: displayTitle,
                        podcastTitle: podcast.author,
                        artworkUrl: displayArt,
                        description: feed.podcastDescription,
                        badgeLabel: "About Show",
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
                  >
                    <Maximize2 className="h-3 w-3" />
                    Full View
                  </button>
                </div>
                {showPodcastAbout && (
                  <div className="mt-1.5">
                    <FormattedShowNotes
                      text={feed.podcastDescription}
                      className="space-y-1.5 text-xs text-slate-300"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Reverse-Chronological Episodes List */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
            Episodes (Most Recent First)
          </h3>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.02] py-12 text-xs text-slate-300">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
            Loading episodes &amp; show notes…
          </div>
        ) : episodes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center text-xs text-slate-400">
            No audio episodes found in this podcast feed.
          </div>
        ) : (
          <div className="space-y-2.5">
            {episodes.map((ep) => {
              const key = ep.guid || ep.audioUrl;
              const isBusy = ingestingGuid === key;
              const inQueue = isEpisodeInQueue({
                guid: ep.guid,
                audioUrl: ep.audioUrl,
                podcastTitle: displayTitle,
                title: ep.title,
              });
              const notesExpanded = expandedNotesGuids.has(key);
              const pubLabel = formatPubDate(ep.pubDate);
              const matchedLibrary = libraryEpisodes.find(
                (le) =>
                  (ep.guid && le.guid === ep.guid) ||
                  (ep.audioUrl && le.audioUrl === ep.audioUrl) ||
                  le.title.toLowerCase() === ep.title.toLowerCase()
              );
              const matchedQueue = matchedLibrary
                ? queue.find((q) => q.episodeId === matchedLibrary.id)
                : undefined;
              const badgeState = deriveTranscriptBadgeState({
                segmentCount: matchedLibrary?.segments.length,
                transcriptStatus: matchedLibrary?.transcriptStatus,
                queueStatus: matchedQueue?.status,
              });

              return (
                <article
                  key={key}
                  className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-white/20"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <h4 className="text-sm font-bold text-white">{ep.title}</h4>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        <TranscriptStatusBadge
                          state={badgeState}
                          progressPct={matchedQueue?.progressPct}
                          segmentCount={matchedLibrary?.segments.length}
                          disabled={isBusy}
                          onRequestTranscribe={
                            badgeState === "untranscribed"
                              ? () => void ingestEpisode(ep, "queue_last")
                              : undefined
                          }
                          compact
                        />
                        {pubLabel && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3 w-3 text-slate-500" />
                            {pubLabel}
                          </span>
                        )}
                        {ep.durationSec ? (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 text-slate-500" />
                            {formatDurationSec(ep.durationSec)}
                          </span>
                        ) : null}
                        {ep.transcriptUrl && (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                            RSS Transcript
                          </span>
                        )}
                      </div>

                      {ep.description && !notesExpanded && (
                        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-400">
                          {ep.description}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5 self-end sm:self-start">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => ingestEpisode(ep, "play")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-current" />
                        )}
                        Play
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => ingestEpisode(ep, "queue_next")}
                        title="Play Next (insert at top of Up Next)"
                        className="inline-flex items-center gap-1 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-2.5 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-50"
                      >
                        <ArrowUpToLine className="h-3.5 w-3.5" />
                        Next
                      </button>

                      <button
                        type="button"
                        disabled={isBusy || inQueue}
                        onClick={() => ingestEpisode(ep, "queue_last")}
                        title="Play Last (append to end of Up Next)"
                        className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-semibold transition disabled:opacity-55 ${
                          inQueue
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                            : "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                        }`}
                      >
                        {inQueue ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Queued
                          </>
                        ) : (
                          <>
                            <ListPlus className="h-3.5 w-3.5" />
                            Last
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Expandable Show Notes + Complete Popup per Episode */}
                  {ep.description && (
                    <div className="mt-3 border-t border-white/10 pt-2.5">
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => toggleNotes(key)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-300 transition hover:text-indigo-200"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          {notesExpanded ? "Hide Show Notes" : "Show Notes"}
                          {notesExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setPopupNotes({
                              title: ep.title,
                              podcastTitle: displayTitle,
                              artworkUrl: ep.artworkUrl || displayArt,
                              pubDate: ep.pubDate,
                              durationSec: ep.durationSec,
                              description: ep.description,
                              badgeLabel: "Complete Show Notes",
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-200 transition hover:bg-indigo-500/25 hover:text-white"
                        >
                          <Maximize2 className="h-3 w-3" />
                          Full Show Notes
                        </button>
                      </div>

                      {notesExpanded && (
                        <div className="mt-2 rounded-xl border border-white/10 bg-black/30 p-3">
                          <FormattedShowNotes
                            text={ep.description}
                            className="space-y-2 text-xs text-slate-200"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
      <ShowNotesModal data={popupNotes} onClose={() => setPopupNotes(null)} />
    </div>
  );
}

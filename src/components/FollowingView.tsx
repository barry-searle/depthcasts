"use client";

import React, { useMemo, useState } from "react";
import {
  BookmarkCheck,
  Rss,
  RefreshCw,
  Trash2,
  Loader2,
  Plus,
  CheckCircle2,
  AlertCircle,
  ListMusic,
  Sparkles,
  ChevronRight,
  LayoutGrid,
  List,
  Search,
  Calendar,
  Download,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
} from "lucide-react";
import type { FollowedPodcast } from "@/lib/following-store";
import { formatEpisodePubDate, sortQueueByPubDate } from "@/lib/rss-utils";
import { EpisodeRecord } from "@/lib/types";

type SmartFilter = "all" | "auto_download";
type ShowDateSort = "newest" | "oldest";

interface FollowingViewProps {
  followedPodcasts: FollowedPodcast[];
  isCheckingAll: boolean;
  lastCheckSummary: string | null;
  onFollowByUrl: (params: {
    feedUrl: string;
    podcastTitle?: string;
    author?: string;
    artworkUrl?: string;
    queueLatestNow?: boolean;
  }) => Promise<void>;
  onToggleAutoTranscribe: (id: string, nextValue: boolean) => Promise<void>;
  onUnfollow: (id: string) => Promise<void>;
  onCheckForNewEpisodes: (id?: string, queueLatestIfNoneNew?: boolean) => Promise<EpisodeRecord[]>;
  onOpenNextUp: () => void;
  onOpenPodcast?: (show: FollowedPodcast) => void;
}

const SUGGESTED_SHOWS = [
  {
    label: "The Ezra Klein Show",
    feedUrl: "https://feeds.simplecast.com/82FI35Px",
  },
  {
    label: "Hard Fork",
    feedUrl: "https://feeds.simplecast.com/l2i9YnTd",
  },
];

export function FollowingView({
  followedPodcasts,
  isCheckingAll,
  lastCheckSummary,
  onFollowByUrl,
  onToggleAutoTranscribe,
  onUnfollow,
  onCheckForNewEpisodes,
  onOpenNextUp,
  onOpenPodcast,
}: FollowingViewProps) {
  const [feedUrl, setFeedUrl] = useState("");
  const [queueLatestOnFollow, setQueueLatestOnFollow] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");
  const [smartFilter, setSmartFilter] = useState<SmartFilter>("all");
  const [sortOrder, setSortOrder] = useState<ShowDateSort>("newest");
  const [filterText, setFilterText] = useState("");
  const [showAddRss, setShowAddRss] = useState(false);

  async function handleSubmitFollow(e: React.FormEvent) {
    e.preventDefault();
    if (!feedUrl.trim()) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await onFollowByUrl({
        feedUrl: feedUrl.trim(),
        queueLatestNow: queueLatestOnFollow,
      });
      setFeedUrl("");
      setShowAddRss(false);
      setNotice(
        queueLatestOnFollow
          ? "Followed podcast and queued its latest episode to Up Next for transcription."
          : "Followed podcast. New episodes will automatically transcribe and appear in Up Next."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not follow podcast.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickFollow(url: string, label: string) {
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await onFollowByUrl({
        feedUrl: url,
        podcastTitle: label,
        queueLatestNow: queueLatestOnFollow,
      });
      setNotice(`Now following ${label}!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not follow ${label}.`);
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePerShowCheck(id: string, queueLatestIfNoneNew: boolean) {
    setCheckingId(id);
    setError(null);
    setNotice(null);
    try {
      const added = await onCheckForNewEpisodes(id, queueLatestIfNoneNew);
      if (added.length > 0) {
        setNotice(
          `Added ${added.length} episode${added.length > 1 ? "s" : ""} to Up Next for automatic transcription.`
        );
      } else {
        setNotice("Feed checked — no new episodes since the last check.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to check feed.");
    } finally {
      setCheckingId(null);
    }
  }

  const followedUrls = new Set(followedPodcasts.map((p) => p.feedUrl.toLowerCase()));

  const visiblePodcasts = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    // Deduplicate by feedUrl so each followed show appears exactly once
    const uniqueByFeed = new Map<string, FollowedPodcast>();
    for (const show of followedPodcasts) {
      const key = (show.feedUrl || show.id).trim().toLowerCase();
      if (!uniqueByFeed.has(key)) uniqueByFeed.set(key, show);
    }

    const list = Array.from(uniqueByFeed.values()).filter((show) => {
      if (smartFilter === "auto_download" && !show.autoTranscribe) return false;
      if (!q) return true;
      return `${show.podcastTitle} ${show.author || ""} ${show.latestEpisodeTitle || ""}`
        .toLowerCase()
        .includes(q);
    });

    return sortQueueByPubDate(
      list,
      (show) => show.latestPubDate || show.followedAt,
      sortOrder
    );
  }, [filterText, followedPodcasts, smartFilter, sortOrder]);

  return (
    <div className="space-y-5 pb-40">
      {/* Pocket Casts-style Podcasts Header + Smart Filters + View Toggle */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-indigo-300">
            <BookmarkCheck className="h-4 w-4" />
            <span>Podcasts ({followedPodcasts.length})</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowAddRss((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <Rss className="h-3.5 w-3.5" />
              {showAddRss ? "Hide RSS" : "Add RSS"}
            </button>

            <button
              type="button"
              disabled={isCheckingAll || followedPodcasts.length === 0}
              onClick={() => onCheckForNewEpisodes()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isCheckingAll ? "animate-spin" : ""}`} />
              {isCheckingAll ? "Refreshing…" : "Refresh"}
            </button>

            <div className="inline-flex rounded-xl border border-white/10 bg-black/40 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                title="Grid view"
                aria-label="Grid view"
                className={`rounded-lg p-1.5 transition ${
                  viewMode === "grid"
                    ? "bg-indigo-500 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                title="List view"
                aria-label="List view"
                className={`rounded-lg p-1.5 transition ${
                  viewMode === "list"
                    ? "bg-indigo-500 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Smart Filter & Chronological Sort Bar */}
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: "All Shows" },
                { id: "auto_download", label: "Auto-Download On" },
              ] as Array<{ id: SmartFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSmartFilter(f.id)}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  smartFilter === f.id
                    ? "bg-indigo-500 text-white"
                    : "border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                {f.label}
              </button>
            ))}

            <div className="ml-1 inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSortOrder("newest")}
                title="Sort shows by most recent episode (newest first)"
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  sortOrder === "newest"
                    ? "border border-indigo-400/50 bg-indigo-500/20 text-indigo-200"
                    : "border border-white/10 bg-white/5 text-slate-400 hover:text-white"
                }`}
              >
                <ArrowDownWideNarrow className="h-3 w-3" />
                Newest
              </button>
              <button
                type="button"
                onClick={() => setSortOrder("oldest")}
                title="Sort shows by most recent episode (oldest first)"
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  sortOrder === "oldest"
                    ? "border border-indigo-400/50 bg-indigo-500/20 text-indigo-200"
                    : "border border-white/10 bg-white/5 text-slate-400 hover:text-white"
                }`}
              >
                <ArrowUpNarrowWide className="h-3 w-3" />
                Oldest
              </button>
            </div>
          </div>

          {followedPodcasts.length > 0 && (
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter subscriptions…"
                className="w-full rounded-xl border border-white/10 bg-black/40 py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* Optional Add-by-RSS panel */}
        {showAddRss && (
          <div className="mt-3 border-t border-white/10 pt-3">
            <form onSubmit={handleSubmitFollow} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={feedUrl}
                onChange={(e) => setFeedUrl(e.target.value)}
                placeholder="Paste podcast RSS URL to follow..."
                className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={submitting || !feedUrl.trim()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Follow RSS
              </button>
            </form>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-2 text-slate-300">
                <input
                  type="checkbox"
                  checked={queueLatestOnFollow}
                  onChange={(e) => setQueueLatestOnFollow(e.target.checked)}
                  className="accent-indigo-500"
                />
                Queue latest episode to Up Next when following
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-500">Quick follow:</span>
                {SUGGESTED_SHOWS.map((s) => {
                  const already = followedUrls.has(s.feedUrl.toLowerCase());
                  return (
                    <button
                      key={s.feedUrl}
                      type="button"
                      disabled={submitting || already}
                      onClick={() => handleQuickFollow(s.feedUrl, s.label)}
                      className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-indigo-400/50 hover:text-white disabled:opacity-45"
                    >
                      <Rss className="h-3 w-3" />
                      {already ? `Following ${s.label}` : s.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {(notice || lastCheckSummary) && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              {notice || lastCheckSummary}
            </span>
            <button
              type="button"
              onClick={onOpenNextUp}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 font-semibold text-emerald-100 hover:bg-emerald-500/30"
            >
              <ListMusic className="h-3.5 w-3.5" />
              Up Next
            </button>
          </div>
        )}

        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Subscriptions Grid / List */}
      {visiblePodcasts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center">
          <BookmarkCheck className="mx-auto h-8 w-8 text-slate-500" />
          <p className="mt-2 text-sm font-medium text-white">
            {followedPodcasts.length === 0
              ? "No followed podcasts yet"
              : "No subscriptions match this filter"}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {followedPodcasts.length === 0
              ? "Search and follow shows from Discover to see your cover-art grid here and auto-transcribe new episodes."
              : "Try switching back to All Shows or clearing your filter."}
          </p>
        </div>
      ) : viewMode === "grid" ? (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {visiblePodcasts.map((show) => {
            const isCheckingThis = checkingId === show.id;
            return (
              <div
                key={show.id}
                onClick={() => onOpenPodcast?.(show)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpenPodcast?.(show);
                  }
                }}
                className="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-2.5 transition hover:border-indigo-400/50 hover:bg-white/[0.05]"
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-black/40">
                  {show.artworkUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={show.artworkUrl}
                      alt={show.podcastTitle}
                      className="h-full w-full object-cover transition group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-indigo-500/20 text-indigo-300">
                      <Rss className="h-10 w-10" />
                    </div>
                  )}

                  {/* Auto-Transcribe / Unplayed badge */}
                  {show.autoTranscribe && (
                    <span
                      title="Auto-transcribing new episodes"
                      className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-amber-300 backdrop-blur"
                    >
                      <Sparkles className="h-2.5 w-2.5" />
                      Auto
                    </span>
                  )}

                  {/* Quick Queue Latest overlay button */}
                  <button
                    type="button"
                    disabled={isCheckingThis}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handlePerShowCheck(show.id, true);
                    }}
                    title="Queue latest episode to Up Next"
                    aria-label={`Queue latest episode of ${show.podcastTitle}`}
                    className="absolute right-2 bottom-2 flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/90 text-white shadow-lg backdrop-blur transition hover:bg-indigo-400 disabled:opacity-50"
                  >
                    {isCheckingThis ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ListMusic className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                <h3 className="mt-2 truncate text-xs font-bold text-white group-hover:text-indigo-200">
                  {show.podcastTitle}
                </h3>
                {formatEpisodePubDate(show.latestPubDate) && (
                  <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-medium text-indigo-300">
                    <Calendar className="h-2.5 w-2.5 shrink-0" />
                    Latest: {formatEpisodePubDate(show.latestPubDate)}
                  </p>
                )}
                {show.latestEpisodeTitle && (
                  <p className="mt-0.5 truncate text-[10px] text-slate-400">
                    {show.latestEpisodeTitle}
                  </p>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void onToggleAutoTranscribe(show.id, !show.autoTranscribe);
                  }}
                  title="Auto-download new episodes and add them to Up Next"
                  className={`mt-2 inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
                    show.autoTranscribe
                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                      : "border-white/10 bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Download className="h-3 w-3" />
                  {show.autoTranscribe ? "Auto-download On" : "Auto-download Off"}
                </button>
              </div>
            );
          })}
        </section>
      ) : (
        <section className="space-y-3">
          {visiblePodcasts.map((show) => {
            const isCheckingThis = checkingId === show.id;
            return (
              <div
                key={show.id}
                onClick={() => onOpenPodcast?.(show)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpenPodcast?.(show);
                  }
                }}
                className="group flex cursor-pointer flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-indigo-400/45 hover:bg-white/[0.05] sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3.5">
                  {show.artworkUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={show.artworkUrl}
                      alt={show.podcastTitle}
                      className="h-14 w-14 shrink-0 rounded-xl object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300">
                      <Rss className="h-6 w-6" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <h3 className="truncate text-sm font-bold text-white group-hover:text-indigo-200">
                        {show.podcastTitle}
                      </h3>
                      {formatEpisodePubDate(show.latestPubDate) && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-200">
                          <Calendar className="h-2.5 w-2.5" />
                          Latest: {formatEpisodePubDate(show.latestPubDate)}
                        </span>
                      )}
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-indigo-300" />
                    </div>
                    {show.latestEpisodeTitle && (
                      <p className="mt-0.5 truncate text-xs text-slate-300">
                        {show.latestEpisodeTitle}
                      </p>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                      <label
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex cursor-pointer items-center gap-1.5 text-slate-200"
                      >
                        <input
                          type="checkbox"
                          checked={show.autoTranscribe}
                          onChange={(e) => onToggleAutoTranscribe(show.id, e.target.checked)}
                          className="accent-indigo-500"
                        />
                        <Download className="h-3 w-3 text-emerald-400" />
                        Auto-download new episodes → Up Next
                      </label>
                      {show.lastCheckedAt && (
                        <span>
                          Checked {new Date(show.lastCheckedAt).toLocaleTimeString()}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex shrink-0 flex-wrap items-center gap-1.5 self-end sm:self-center"
                >
                  <button
                    type="button"
                    disabled={isCheckingThis}
                    onClick={() => handlePerShowCheck(show.id, true)}
                    className="inline-flex items-center gap-1 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-50"
                  >
                    {isCheckingThis ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ListMusic className="h-3.5 w-3.5" />
                    )}
                    Queue Latest
                  </button>

                  <button
                    type="button"
                    disabled={isCheckingThis}
                    onClick={() => handlePerShowCheck(show.id, false)}
                    title="Check RSS for new episodes"
                    className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isCheckingThis ? "animate-spin" : ""}`} />
                    Check
                  </button>

                  <button
                    type="button"
                    onClick={() => onUnfollow(show.id)}
                    aria-label={`Unfollow ${show.podcastTitle}`}
                    className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}

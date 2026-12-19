"use client";

import React, { useState } from "react";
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
} from "lucide-react";
import type { FollowedPodcast } from "@/lib/following-store";
import { EpisodeRecord } from "@/lib/types";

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
      setNotice(
        queueLatestOnFollow
          ? "Followed podcast and queued its latest episode to Next Up for transcription."
          : "Followed podcast. New episodes will automatically transcribe and appear in Next Up."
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
          `Added ${added.length} episode${added.length > 1 ? "s" : ""} to Next Up for automatic transcription.`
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

  return (
    <div className="space-y-6 pb-40">
      {/* Follow a Podcast Card */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-indigo-300">
            <BookmarkCheck className="h-4 w-4" />
            <span>Follow Podcasts (Auto-Transcribe → Next Up)</span>
          </div>

          <button
            type="button"
            disabled={isCheckingAll || followedPodcasts.length === 0}
            onClick={() => onCheckForNewEpisodes()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isCheckingAll ? "animate-spin" : ""}`} />
            {isCheckingAll ? "Checking Feeds..." : "Check for New Episodes"}
          </button>
        </div>

        <p className="mt-1 text-xs text-slate-400">
          When a followed podcast publishes a new episode, Depthcasts automatically adds it to{" "}
          <button
            type="button"
            onClick={onOpenNextUp}
            className="font-semibold text-indigo-300 underline-offset-2 hover:underline"
          >
            Next Up
          </button>{" "}
          and transcribes it proactively in the background. You can also follow shows directly from{" "}
          <strong>Search</strong> or <strong>Feeds</strong>.
        </p>

        <form onSubmit={handleSubmitFollow} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            type="url"
            value={feedUrl}
            onChange={(e) => setFeedUrl(e.target.value)}
            placeholder="Paste podcast RSS URL to follow..."
            className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={submitting || !feedUrl.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-50"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Follow Show
          </button>
        </form>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2 text-slate-300">
            <input
              type="checkbox"
              checked={queueLatestOnFollow}
              onChange={(e) => setQueueLatestOnFollow(e.target.checked)}
              className="accent-indigo-500"
            />
            Queue latest episode to Next Up immediately when following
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
              View Next Up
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

      {/* Followed Shows List */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
            Following ({followedPodcasts.length})
          </h2>
          <span className="text-[11px] text-slate-500">
            Auto-checks every 5 minutes while open
          </span>
        </div>

        {followedPodcasts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center">
            <BookmarkCheck className="mx-auto h-8 w-8 text-slate-500" />
            <p className="mt-2 text-sm font-medium text-white">No followed podcasts yet</p>
            <p className="mt-1 text-xs text-slate-400">
              Follow a podcast above or from the Search page to automatically transcribe new
              episodes and send them to Next Up.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {followedPodcasts.map((show) => {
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
                      <div className="flex items-center gap-1.5">
                        <h3 className="truncate text-sm font-bold text-white group-hover:text-indigo-200">
                          {show.podcastTitle}
                        </h3>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-indigo-300" />
                      </div>
                      {show.latestEpisodeTitle && (
                        <p className="mt-0.5 truncate text-xs text-slate-300">
                          Latest: {show.latestEpisodeTitle}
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
                          <Sparkles className="h-3 w-3 text-amber-400" />
                          Auto-transcribe new episodes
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
          </div>
        )}
      </section>
    </div>
  );
}

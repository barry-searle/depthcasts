"use client";

import React, { useState } from "react";
import {
  Search,
  Loader2,
  Play,
  Rss,
  FileText,
  Clock,
  Mic2,
  Sparkles,
  AlertCircle,
  ArrowRight,
  Plus,
  Check,
} from "lucide-react";
import { EpisodeRecord, RssFeedEpisode, RssFeedResult } from "@/lib/types";
import { formatDurationSec, formatTimeMs } from "@/lib/time";
import type {
  EpisodeSearchResult,
  LocalTranscriptMatch,
  PodcastSearchResult,
} from "@/app/api/search/route";

interface SearchViewProps {
  onSelectEpisode: (episode: EpisodeRecord, seekToMs?: number) => void;
  onAddToQueue?: (episode: EpisodeRecord) => void;
  isEpisodeInQueue?: (candidate: {
    id?: string;
    guid?: string;
    audioUrl?: string;
    podcastTitle?: string;
    title?: string;
  }) => boolean;
  followedFeedUrls?: Set<string>;
  onFollowPodcast?: (params: {
    feedUrl: string;
    podcastTitle?: string;
    author?: string;
    artworkUrl?: string;
    queueLatestNow?: boolean;
  }) => Promise<void>;
}

type SearchFilter = "all" | "podcasts" | "episodes" | "transcripts";

const SUGGESTED_QUERIES = [
  "Ezra Klein",
  "AI moats",
  "housing",
  "sleep",
  "Lex Fridman",
  "climate",
];

export function SearchView({
  onSelectEpisode,
  onAddToQueue,
  isEpisodeInQueue,
  followedFeedUrls,
  onFollowPodcast,
}: SearchViewProps) {
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [filter, setFilter] = useState<SearchFilter>("all");
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [localMatches, setLocalMatches] = useState<LocalTranscriptMatch[]>([]);
  const [podcasts, setPodcasts] = useState<PodcastSearchResult[]>([]);
  const [episodes, setEpisodes] = useState<EpisodeSearchResult[]>([]);

  // Inline RSS expansion when user clicks a podcast show result
  const [loadingFeedId, setLoadingFeedId] = useState<number | null>(null);
  const [expandedFeed, setExpandedFeed] = useState<RssFeedResult | null>(null);
  const [ingestingKey, setIngestingKey] = useState<string | null>(null);
  const [queuedKeys, setQueuedKeys] = useState<Set<string>>(new Set());
  const [followingFeedUrl, setFollowingFeedUrl] = useState<string | null>(null);

  async function runSearch(searchTerm: string) {
    const trimmed = searchTerm.trim();
    if (!trimmed) return;
    setQuery(trimmed);
    setSubmittedQuery(trimmed);
    setIsSearching(true);
    setError(null);
    setExpandedFeed(null);

    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Search failed.");
      }
      setLocalMatches(data.localMatches || []);
      setPodcasts(data.podcasts || []);
      setEpisodes(data.episodes || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete search.");
    } finally {
      setIsSearching(false);
    }
  }

  async function handleOpenPodcastFeed(podcast: PodcastSearchResult) {
    if (!podcast.feedUrl) return;
    setLoadingFeedId(podcast.collectionId);
    setError(null);
    try {
      const res = await fetch("/api/rss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedUrl: podcast.feedUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load podcast RSS feed.");
      }
      setExpandedFeed(data as RssFeedResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load podcast RSS feed.");
    } finally {
      setLoadingFeedId(null);
    }
  }

  async function handleIngestEpisode(
    params: {
      key: string;
      guid: string;
      audioUrl: string;
      transcriptUrl?: string;
      transcriptType?: string;
      title: string;
      podcastTitle: string;
      description?: string;
      pubDate?: string;
      durationSec?: number;
      artworkUrl?: string;
    },
    action: "play" | "queue" = "play"
  ) {
    setIngestingKey(`${action}:${params.key}`);
    setError(null);
    try {
      const res = await fetch("/api/episodes/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const data = await res.json();
      if (!res.ok && res.status !== 202) {
        throw new Error(data.error || "Failed to load episode.");
      }
      const ep = data.episode as EpisodeRecord;
      if (action === "queue" && onAddToQueue) {
        onAddToQueue(ep);
        setQueuedKeys((prev) => new Set(prev).add(params.key));
      } else {
        onSelectEpisode(ep);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load episode.");
    } finally {
      setIngestingKey(null);
    }
  }

  const totalResults = localMatches.length + podcasts.length + episodes.length;
  const showLocal = filter === "all" || filter === "transcripts";
  const showPodcasts = filter === "all" || filter === "podcasts";
  const showEpisodes = filter === "all" || filter === "episodes";

  return (
    <div className="space-y-6 pb-40">
      {/* Search Box */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex items-center gap-2 text-sm font-medium text-indigo-300">
          <Search className="h-4 w-4" />
          <span>Search by Topic, Guest, or Host Name</span>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Searches across your synced transcripts &amp; library as well as millions of podcasts and
          episodes worldwide.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch(query);
          }}
          className="mt-3 flex flex-col gap-2 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Try "Ezra Klein", "AI moats", "Andrew Huberman", or "housing"...'
              className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 pr-3.5 pl-10 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={isSearching || !query.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSearching ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Searching...
              </>
            ) : (
              <>
                <Search className="h-4 w-4" />
                Search
              </>
            )}
          </button>
        </form>

        {/* Suggested Topics & Names */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-500">Try:</span>
          {SUGGESTED_QUERIES.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => runSearch(term)}
              className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-indigo-400/50 hover:bg-indigo-500/15 hover:text-white"
            >
              {term}
            </button>
          ))}
        </div>

        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Filter Pills */}
      {submittedQuery && !isSearching && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: `All (${totalResults})` },
                { id: "podcasts", label: `Podcasts (${podcasts.length})` },
                { id: "episodes", label: `Episodes (${episodes.length})` },
                { id: "transcripts", label: `In Transcripts (${localMatches.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  filter === tab.id
                    ? "bg-indigo-500 text-white"
                    : "border border-white/10 bg-white/5 text-slate-300 hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-500">
            Results for &ldquo;{submittedQuery}&rdquo;
          </span>
        </div>
      )}

      {/* Expanded Podcast RSS Feed Drawer (when user clicks a Podcast result) */}
      {expandedFeed && (
        <section className="rounded-2xl border border-indigo-400/40 bg-indigo-500/10 p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-semibold tracking-wider text-indigo-300 uppercase">
                RSS Feed Loaded
              </span>
              <h3 className="text-sm font-bold text-white">{expandedFeed.podcastTitle}</h3>
            </div>
            <button
              type="button"
              onClick={() => setExpandedFeed(null)}
              className="text-xs text-slate-300 hover:text-white"
            >
              Close
            </button>
          </div>

          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {expandedFeed.episodes.slice(0, 15).map((ep: RssFeedEpisode) => {
              const key = `rss:${ep.guid}`;
              const isPlayingLoad = ingestingKey === `play:${key}`;
              const isQueueLoad = ingestingKey === `queue:${key}`;
              const isQueued =
                queuedKeys.has(key) ||
                Boolean(
                  isEpisodeInQueue?.({
                    guid: ep.guid,
                    audioUrl: ep.audioUrl,
                    podcastTitle: expandedFeed.podcastTitle,
                    title: ep.title,
                  })
                );
              const payload = {
                key,
                guid: ep.guid,
                audioUrl: ep.audioUrl,
                transcriptUrl: ep.transcriptUrl,
                transcriptType: ep.transcriptType,
                title: ep.title,
                podcastTitle: expandedFeed.podcastTitle,
                description: ep.description,
                pubDate: ep.pubDate,
                durationSec: ep.durationSec,
                artworkUrl: ep.artworkUrl,
              };
              return (
                <div
                  key={ep.guid}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/40 p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-white">{ep.title}</p>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
                      {ep.transcriptUrl ? (
                        <span className="text-emerald-300">Synced Transcript</span>
                      ) : (
                        <span className="text-amber-300">Cloud Run Whisper</span>
                      )}
                      {ep.durationSec && <span>· {formatDurationSec(ep.durationSec)}</span>}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {onAddToQueue && (
                      <button
                        type="button"
                        disabled={Boolean(ingestingKey) || isQueued}
                        onClick={() => handleIngestEpisode(payload, "queue")}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                          isQueued
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                            : "border-white/15 bg-white/5 text-slate-200 hover:border-indigo-400 hover:text-white"
                        }`}
                      >
                        {isQueueLoad ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : isQueued ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Plus className="h-3 w-3" />
                        )}
                        {isQueued ? "In Next Up" : "Next Up"}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={Boolean(ingestingKey)}
                      onClick={() => handleIngestEpisode(payload, "play")}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-500 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-60"
                    >
                      {isPlayingLoad ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Play className="h-3 w-3 fill-current" />
                      )}
                      Play
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 1. Local Transcript & Library Matches */}
      {showLocal && localMatches.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <h2 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
              Matches in Your Library &amp; Transcripts
            </h2>
          </div>

          <div className="space-y-2.5">
            {localMatches.map(({ episode, matchingSegments }) => (
              <div
                key={episode.id}
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <span className="text-[11px] font-semibold tracking-wider text-indigo-300 uppercase">
                      {episode.podcastTitle}
                    </span>
                    <h3 className="mt-0.5 text-sm font-semibold text-white">{episode.title}</h3>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {onAddToQueue && (() => {
                      const alreadyInQueue = Boolean(isEpisodeInQueue?.(episode));
                      return (
                        <button
                          type="button"
                          disabled={alreadyInQueue}
                          onClick={() => onAddToQueue(episode)}
                          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                            alreadyInQueue
                              ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                              : "border-white/15 bg-white/5 text-slate-200 hover:border-indigo-400 hover:text-white"
                          }`}
                        >
                          {alreadyInQueue ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          {alreadyInQueue ? "In Next Up" : "Next Up"}
                        </button>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => onSelectEpisode(episode)}
                      className="inline-flex items-center gap-1 rounded-xl bg-indigo-500/20 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/30"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Open
                    </button>
                  </div>
                </div>

                {matchingSegments.length > 0 && (
                  <div className="mt-3 space-y-1.5 border-t border-white/10 pt-3">
                    {matchingSegments.map((seg, idx) => (
                      <button
                        key={`${seg.startMs}-${idx}`}
                        type="button"
                        onClick={() => onSelectEpisode(episode, seg.startMs)}
                        className="flex w-full items-start gap-2.5 rounded-xl bg-black/30 p-2.5 text-left transition hover:bg-indigo-500/15"
                      >
                        <span className="shrink-0 rounded bg-indigo-500/25 px-1.5 py-0.5 font-mono text-[11px] text-indigo-200">
                          {formatTimeMs(seg.startMs)}
                        </span>
                        <div className="min-w-0 flex-1 text-xs leading-relaxed text-slate-300">
                          {seg.speaker && (
                            <span className="mr-1.5 font-semibold text-white">
                              {seg.speaker}:
                            </span>
                          )}
                          <span>{seg.text}</span>
                        </div>
                        <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 2. Global Podcasts (Shows / Hosts) */}
      {showPodcasts && podcasts.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Mic2 className="h-4 w-4 text-indigo-400" />
            <h2 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
              Podcasts &amp; Hosts
            </h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {podcasts.map((pod) => {
              const isLoading = loadingFeedId === pod.collectionId;
              return (
                <div
                  key={pod.collectionId}
                  className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5"
                >
                  {pod.artworkUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={pod.artworkUrl}
                      alt={pod.title}
                      className="h-14 w-14 shrink-0 rounded-xl object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300">
                      <Rss className="h-6 w-6" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-semibold text-white">{pod.title}</h3>
                    <p className="truncate text-xs text-slate-400">{pod.author}</p>
                    {pod.genre && (
                      <span className="mt-1 inline-block rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-300">
                        {pod.genre}
                      </span>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-col gap-1.5 sm:flex-row">
                    {onFollowPodcast && pod.feedUrl && (
                      <button
                        type="button"
                        disabled={
                          followingFeedUrl === pod.feedUrl ||
                          followedFeedUrls?.has(pod.feedUrl.toLowerCase())
                        }
                        onClick={async () => {
                          if (!pod.feedUrl) return;
                          setFollowingFeedUrl(pod.feedUrl);
                          try {
                            await onFollowPodcast({
                              feedUrl: pod.feedUrl,
                              podcastTitle: pod.title,
                              author: pod.author,
                              artworkUrl: pod.artworkUrl,
                              queueLatestNow: false,
                            });
                          } finally {
                            setFollowingFeedUrl(null);
                          }
                        }}
                        className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-semibold transition disabled:opacity-70 ${
                          followedFeedUrls?.has(pod.feedUrl.toLowerCase())
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                            : "border-white/15 bg-white/5 text-slate-200 hover:border-indigo-400 hover:text-white"
                        }`}
                      >
                        {followingFeedUrl === pod.feedUrl ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : followedFeedUrls?.has(pod.feedUrl.toLowerCase()) ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        {followedFeedUrls?.has(pod.feedUrl.toLowerCase()) ? "Following" : "Follow"}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isLoading || !pod.feedUrl}
                      onClick={() => handleOpenPodcastFeed(pod)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-50"
                    >
                      {isLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Rss className="h-3.5 w-3.5" />
                      )}
                      Episodes
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Global Podcast Episodes (Topics & Guests) */}
      {showEpisodes && episodes.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-emerald-400" />
            <h2 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
              Matching Episodes
            </h2>
          </div>

          <div className="space-y-2.5">
            {episodes.map((ep) => {
              const key = `ep:${ep.trackId}`;
              const isPlayingLoad = ingestingKey === `play:${key}`;
              const isQueueLoad = ingestingKey === `queue:${key}`;
              const isQueued =
                queuedKeys.has(key) ||
                Boolean(
                  isEpisodeInQueue?.({
                    guid: ep.guid,
                    audioUrl: ep.audioUrl,
                    podcastTitle: ep.podcastTitle,
                    title: ep.title,
                  })
                );
              const payload = ep.audioUrl
                ? {
                    key,
                    guid: ep.guid,
                    audioUrl: ep.audioUrl,
                    title: ep.title,
                    podcastTitle: ep.podcastTitle,
                    description: ep.description,
                    pubDate: ep.pubDate,
                    durationSec: ep.durationSec,
                    artworkUrl: ep.artworkUrl,
                  }
                : null;
              return (
                <div
                  key={ep.trackId}
                  className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 sm:flex-row sm:items-start"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {ep.artworkUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={ep.artworkUrl}
                        alt={ep.podcastTitle}
                        className="h-12 w-12 shrink-0 rounded-xl object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-semibold tracking-wider text-indigo-300 uppercase">
                        {ep.podcastTitle}
                      </p>
                      <h3 className="mt-0.5 text-sm font-semibold text-white">{ep.title}</h3>
                      {ep.description && (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-400">
                          {ep.description}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        {ep.durationSec && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatDurationSec(ep.durationSec)}
                          </span>
                        )}
                        {ep.pubDate && (
                          <span>· {new Date(ep.pubDate).toLocaleDateString()}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-start">
                    {onAddToQueue && (
                      <button
                        type="button"
                        disabled={Boolean(ingestingKey) || !payload || isQueued}
                        onClick={() => payload && handleIngestEpisode(payload, "queue")}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-55 ${
                          isQueued
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                            : "border-white/15 bg-white/5 text-slate-200 hover:border-indigo-400 hover:text-white"
                        }`}
                      >
                        {isQueueLoad ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : isQueued ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        {isQueued ? "In Next Up" : "Next Up"}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={Boolean(ingestingKey) || !payload}
                      onClick={() => payload && handleIngestEpisode(payload, "play")}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-50"
                    >
                      {isPlayingLoad ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current" />
                      )}
                      Listen
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Empty state after search */}
      {submittedQuery && !isSearching && totalResults === 0 && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-8 text-center">
          <Search className="mx-auto h-8 w-8 text-slate-500" />
          <p className="mt-2 text-sm font-medium text-white">
            No matches found for &ldquo;{submittedQuery}&rdquo;
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Try a broader topic, a host name, or paste a direct RSS URL in Feeds &amp; Samples.
          </p>
        </div>
      )}
    </div>
  );
}

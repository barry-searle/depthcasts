"use client";

import React, { useEffect, useState } from "react";
import {
  Search,
  Rss,
  Plus,
  Check,
  Loader2,
  Tag,
  Compass,
  X,
  Play,
  ListPlus,
  FileText,
  Clock,
  Maximize2,
  Sparkles,
  ArrowUpToLine,
} from "lucide-react";
import { EpisodeRecord } from "@/lib/types";
import { formatDurationSec, formatTimeMs } from "@/lib/time";
import { ShowNotesModal, ShowNotesPopupData } from "./ShowNotesModal";
import {
  TranscriptStatusBadge,
  deriveTranscriptBadgeState,
} from "./TranscriptStatusBadge";
import type {
  EpisodeSearchResult,
  LocalTranscriptMatch,
  PodcastSearchResult,
} from "@/app/api/search/route";

interface DiscoverViewProps {
  onSelectEpisode: (episode: EpisodeRecord, seekToMs?: number) => void;
  onUnpackAtTimestamp?: (episode: EpisodeRecord, timestampMs: number) => void;
  onAddToQueue: (episode: EpisodeRecord, position?: "next" | "last") => void;
  isEpisodeInQueue: (candidate: {
    id?: string;
    guid?: string;
    audioUrl?: string;
    podcastTitle?: string;
    title?: string;
  }) => boolean;
  followedFeedUrls: Set<string>;
  onFollowPodcast: (params: {
    feedUrl: string;
    podcastTitle?: string;
    author?: string;
    artworkUrl?: string;
    queueLatestNow?: boolean;
  }) => Promise<void>;
  onOpenPodcast?: (podcast: {
    feedUrl: string;
    title: string;
    author?: string;
    artworkUrl?: string;
  }) => void;
}

const CATEGORIES = [
  { id: "trending", label: "Trending" },
  { id: "ai", label: "AI & Tech" },
  { id: "business", label: "Business" },
  { id: "news", label: "News" },
  { id: "science", label: "Science" },
  { id: "history", label: "History" },
  { id: "society", label: "Culture" },
  { id: "comedy", label: "Comedy" },
  { id: "health", label: "Health" },
];

const QUICK_TAGS = ["LLMs", "Startups", "Geopolitics", "Investing", "Neuroscience", "Robotics"];

export function DiscoverView({
  onSelectEpisode,
  onUnpackAtTimestamp,
  onAddToQueue,
  isEpisodeInQueue,
  followedFeedUrls,
  onFollowPodcast,
  onOpenPodcast,
}: DiscoverViewProps) {
  const [searchScope, setSearchScope] = useState<"all" | "transcripts" | "podcasts" | "episodes">("all");
  // Primary search state (default input ready to search podcasts by name/host/topic)
  const [searchQuery, setSearchQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchPodcasts, setSearchPodcasts] = useState<PodcastSearchResult[]>([]);
  const [searchEpisodes, setSearchEpisodes] = useState<EpisodeSearchResult[]>([]);
  const [localMatches, setLocalMatches] = useState<LocalTranscriptMatch[]>([]);
  const [ingestingKey, setIngestingKey] = useState<string | null>(null);
  const [popupNotes, setPopupNotes] = useState<ShowNotesPopupData | null>(null);
  const [loadingPopupNotes, setLoadingPopupNotes] = useState(false);

  // Browse state (categories & tags)
  const [activeCategory, setActiveCategory] = useState("trending");
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [browsePodcasts, setBrowsePodcasts] = useState<PodcastSearchResult[]>([]);
  const [loadingBrowse, setLoadingBrowse] = useState(true);

  // Optional tucked-away RSS feed input for power users
  const [showRssInput, setShowRssInput] = useState(false);
  const [rssUrl, setRssUrl] = useState("");
  const [addingRss, setAddingRss] = useState(false);
  const [rssMessage, setRssMessage] = useState<string | null>(null);
  const [followingFeed, setFollowingFeed] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingBrowse(true);
      try {
        const qs = activeTag
          ? `tag=${encodeURIComponent(activeTag)}`
          : `category=${encodeURIComponent(activeCategory)}`;
        const res = await fetch(`/api/discover?${qs}`);
        if (!res.ok) return;
        const data = (await res.json()) as { podcasts?: PodcastSearchResult[] };
        if (active) setBrowsePodcasts(Array.isArray(data.podcasts) ? data.podcasts : []);
      } finally {
        if (active) setLoadingBrowse(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeCategory, activeTag]);

  const runNameSearch = async (term: string) => {
    const trimmed = term.trim();
    if (!trimmed) {
      setSubmittedQuery("");
      setSearchPodcasts([]);
      setSearchEpisodes([]);
      setLocalMatches([]);
      setSearchError(null);
      return;
    }

    // Power-user convenience: if someone pastes an https:// RSS URL directly into the search box, follow it seamlessly
    if (/^https?:\/\//i.test(trimmed)) {
      setAddingRss(true);
      setRssMessage(null);
      try {
        await onFollowPodcast({ feedUrl: trimmed, queueLatestNow: true });
        setSearchQuery("");
        setRssMessage("Subscribed to RSS feed & queued latest episode!");
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : "Could not load RSS feed.");
      } finally {
        setAddingRss(false);
      }
      return;
    }

    setSubmittedQuery(trimmed);
    setIsSearching(true);
    setSearchError(null);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
      const data = (await res.json()) as {
        podcasts?: PodcastSearchResult[];
        episodes?: EpisodeSearchResult[];
        localMatches?: LocalTranscriptMatch[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Search failed.");
      setSearchPodcasts(Array.isArray(data.podcasts) ? data.podcasts : []);
      setSearchEpisodes(Array.isArray(data.episodes) ? data.episodes : []);
      setLocalMatches(Array.isArray(data.localMatches) ? data.localMatches : []);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "Could not complete search.");
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runNameSearch(searchQuery);
  };

  const handleRssSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = rssUrl.trim();
    if (!url) return;
    setAddingRss(true);
    setRssMessage(null);
    try {
      await onFollowPodcast({ feedUrl: url, queueLatestNow: true });
      setRssUrl("");
      setRssMessage("Subscribed & queued latest episode!");
    } catch (err) {
      setRssMessage(err instanceof Error ? err.message : "Could not load RSS feed.");
    } finally {
      setAddingRss(false);
    }
  };

  const handleFollowCard = async (e: React.MouseEvent, p: PodcastSearchResult) => {
    e.stopPropagation();
    if (!p.feedUrl) return;
    setFollowingFeed(p.feedUrl);
    try {
      await onFollowPodcast({
        feedUrl: p.feedUrl,
        podcastTitle: p.title,
        author: p.author,
        artworkUrl: p.artworkUrl,
        queueLatestNow: true,
      });
    } finally {
      setFollowingFeed(null);
    }
  };

  const handleOpenCard = (p: PodcastSearchResult) => {
    if (!p.feedUrl || !onOpenPodcast) return;
    onOpenPodcast({
      feedUrl: p.feedUrl,
      title: p.title,
      author: p.author,
      artworkUrl: p.artworkUrl,
    });
  };

  const handleOpenEpisodeShowNotes = async (ep: EpisodeSearchResult) => {
    setPopupNotes({
      title: ep.title,
      podcastTitle: ep.podcastTitle,
      artworkUrl: ep.artworkUrl || "/icons/icon-192.png",
      pubDate: ep.pubDate,
      durationSec: ep.durationSec,
      description: ep.description,
      badgeLabel: "Complete Show Notes",
    });
    setLoadingPopupNotes(true);
    try {
      const res = await fetch("/api/episodes/show-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          podcastTitle: ep.podcastTitle,
          title: ep.title,
          guid: ep.guid,
          audioUrl: ep.audioUrl,
          feedUrl: ep.feedUrl,
        }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { found?: boolean; description?: string };
      if (data.found && data.description) {
        const fullDesc = data.description;
        setPopupNotes((prev) =>
          prev && prev.title === ep.title
            ? {
                ...prev,
                description:
                  fullDesc.length > (prev.description?.length || 0)
                    ? fullDesc
                    : prev.description,
              }
            : prev
        );
      }
    } catch {
      // Keep iTunes description if RSS lookup fails
    } finally {
      setLoadingPopupNotes(false);
    }
  };

  const handleIngestSearchEpisode = async (
    ep: EpisodeSearchResult,
    mode: "play" | "queue_next" | "queue_last"
  ) => {
    if (!ep.audioUrl) return;
    const key = ep.guid || ep.audioUrl;
    setIngestingKey(key);
    try {
      const res = await fetch("/api/episodes/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guid: ep.guid,
          audioUrl: ep.audioUrl,
          title: ep.title,
          podcastTitle: ep.podcastTitle,
          description: ep.description,
          pubDate: ep.pubDate,
          durationSec: ep.durationSec,
          artworkUrl: ep.artworkUrl,
        }),
      });
      const data = (await res.json()) as { episode?: EpisodeRecord };
      if (res.ok && data.episode) {
        if (mode === "queue_next") onAddToQueue(data.episode, "next");
        else if (mode === "queue_last") onAddToQueue(data.episode, "last");
        else onSelectEpisode(data.episode);
      }
    } finally {
      setIngestingKey(null);
    }
  };

  const showingSearchResults = Boolean(submittedQuery);

  return (
    <div className="space-y-5 pb-40">
      {/* Primary Podcast Name Search Box */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Compass className="h-4 w-4 text-sky-400" />
            <span>Discover Podcasts</span>
          </div>

          <button
            type="button"
            onClick={() => setShowRssInput((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-400 transition hover:bg-white/5 hover:text-slate-200"
          >
            <Rss className="h-3 w-3" />
            {showRssInput ? "Hide RSS option" : "Add by RSS link"}
          </button>
        </div>

        {/* Default Search-by-Name Input */}
        <form onSubmit={handleSearchSubmit} className="mt-3 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (!e.target.value.trim()) {
                  setSubmittedQuery("");
                }
              }}
              placeholder="Search podcasts by name, host, or topic (e.g. Ezra Klein, Lex Fridman, AI)…"
              aria-label="Search podcasts by name, host, or topic"
              className="w-full rounded-xl border border-white/15 bg-black/45 py-2.5 pl-10 pr-9 text-sm text-white placeholder-slate-400 focus:border-indigo-400 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  runNameSearch("");
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={isSearching || !searchQuery.trim()}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-indigo-500 px-4 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-40"
          >
            {isSearching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            <span>Search</span>
          </button>
        </form>

        {/* Optional Power-User RSS Feed Entry (hidden by default) */}
        {showRssInput && (
          <form
            onSubmit={handleRssSubmit}
            className="mt-3 flex items-center gap-2 border-t border-white/10 pt-3"
          >
            <div className="relative flex-1">
              <Rss className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="url"
                value={rssUrl}
                onChange={(e) => setRssUrl(e.target.value)}
                placeholder="Paste a direct podcast RSS feed URL (https://…)"
                className="w-full rounded-xl border border-white/10 bg-black/40 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-indigo-400 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={addingRss || !rssUrl.trim()}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-indigo-400/40 bg-indigo-500/20 px-3 text-xs font-semibold text-indigo-100 transition hover:bg-indigo-500/30 disabled:opacity-40"
            >
              {addingRss ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              Follow RSS
            </button>
          </form>
        )}

        {rssMessage && <p className="mt-2 text-xs text-emerald-300">{rssMessage}</p>}
        {searchError && <p className="mt-2 text-xs text-rose-300">{searchError}</p>}
      </section>

      {showingSearchResults ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Results for “{submittedQuery}”
            </h2>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                runNameSearch("");
              }}
              className="text-xs font-semibold text-indigo-300 hover:text-indigo-200"
            >
              ← Back to Browse
            </button>
          </div>

          {/* Search Scope Pills: All / Transcripts ("What was said") / Podcasts / Episodes */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: "All Results" },
                { id: "transcripts", label: `Transcripts (${localMatches.length})` },
                { id: "podcasts", label: `Podcasts (${searchPodcasts.length})` },
                { id: "episodes", label: `Episodes (${searchEpisodes.length})` },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setSearchScope(pill.id)}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  searchScope === pill.id
                    ? "bg-indigo-500 text-white"
                    : "border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {isSearching ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-300">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
              Searching podcasts, episodes &amp; transcripts…
            </div>
          ) : (
            <>
              {/* Cross-Episode Transcript Matches ("Find what was said") — Elevated First */}
              {(searchScope === "all" || searchScope === "transcripts") &&
                localMatches.length > 0 && (
                  <section className="space-y-2.5">
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-emerald-300 uppercase">
                      <FileText className="h-3.5 w-3.5" />
                      In Transcripts — What Was Said ({localMatches.length})
                    </h3>
                    {localMatches.map((m) => (
                      <div
                        key={m.episode.id}
                        className="rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.05] p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="truncate text-[11px] font-semibold text-emerald-300 uppercase">
                                {m.episode.podcastTitle}
                              </p>
                              <TranscriptStatusBadge
                                state={deriveTranscriptBadgeState({
                                  segmentCount: m.episode.segments.length,
                                  transcriptStatus: m.episode.transcriptStatus,
                                })}
                                segmentCount={m.episode.segments.length}
                                compact
                              />
                            </div>
                            <p className="truncate text-sm font-semibold text-white">
                              {m.episode.title}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onSelectEpisode(m.episode, m.matchingSegments[0]?.startMs)
                            }
                            className="shrink-0 rounded-xl bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30"
                          >
                            Jump In
                          </button>
                        </div>
                        {m.matchingSegments.slice(0, 3).map((seg, i) => (
                          <div
                            key={i}
                            className="mt-2 flex items-start justify-between gap-2 rounded-xl bg-black/30 p-2.5 text-xs text-slate-300"
                          >
                            <button
                              type="button"
                              onClick={() => onSelectEpisode(m.episode, seg.startMs)}
                              className="min-w-0 flex-1 text-left hover:text-white"
                            >
                              <span className="mr-2 rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                                {formatTimeMs(seg.startMs)}
                              </span>
                              {seg.speaker && (
                                <span className="mr-1.5 font-semibold text-indigo-300">
                                  {seg.speaker}:
                                </span>
                              )}
                              <span>{seg.text}</span>
                            </button>
                            {onUnpackAtTimestamp && (
                              <button
                                type="button"
                                onClick={() => onUnpackAtTimestamp(m.episode, seg.startMs)}
                                title="Jump to this moment and Unpack"
                                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-200 transition hover:bg-amber-500/25"
                              >
                                <Sparkles className="h-3 w-3" />
                                Unpack
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}
                  </section>
                )}

              {/* Matching Podcasts */}
              {(searchScope === "all" || searchScope === "podcasts") &&
                searchPodcasts.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-xs font-semibold tracking-wider text-indigo-300 uppercase">
                    Podcasts ({searchPodcasts.length})
                  </h3>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                    {searchPodcasts.map((p) => {
                      const isFollowed = Boolean(
                        p.feedUrl && followedFeedUrls.has(p.feedUrl.toLowerCase())
                      );
                      const isBusy = followingFeed === p.feedUrl;
                      return (
                        <div
                          key={p.collectionId}
                          onClick={() => handleOpenCard(p)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              handleOpenCard(p);
                            }
                          }}
                          className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-2.5 transition hover:border-indigo-400/50 hover:bg-white/[0.05]"
                        >
                          <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-black/40">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={p.artworkUrl || "/icons/icon-192.png"}
                              alt={p.title}
                              className="h-full w-full object-cover transition group-hover:scale-[1.03]"
                            />
                            <button
                              type="button"
                              disabled={isBusy || isFollowed}
                              onClick={(e) => handleFollowCard(e, p)}
                              title={isFollowed ? "Following" : `Follow ${p.title}`}
                              aria-label={isFollowed ? "Following" : `Follow ${p.title}`}
                              className={`absolute right-2 bottom-2 flex h-9 w-9 items-center justify-center rounded-xl shadow-lg backdrop-blur-md transition ${
                                isFollowed
                                  ? "bg-emerald-500 text-slate-950"
                                  : "bg-indigo-500/90 text-white hover:bg-indigo-400"
                              }`}
                            >
                              {isBusy ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : isFollowed ? (
                                <Check className="h-4 w-4" />
                              ) : (
                                <Plus className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                          <p className="mt-2 truncate text-xs font-semibold text-white">{p.title}</p>
                          <p className="truncate text-[11px] text-slate-400">{p.author}</p>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Matching Episodes */}
              {(searchScope === "all" || searchScope === "episodes") &&
                searchEpisodes.length > 0 && (
                <section className="space-y-2.5">
                  <h3 className="text-xs font-semibold tracking-wider text-sky-300 uppercase">
                    Episodes ({searchEpisodes.length})
                  </h3>
                  {searchEpisodes.map((ep) => {
                    const key = ep.guid || ep.audioUrl || String(ep.trackId);
                    const busy = ingestingKey === key;
                    const inQueue = isEpisodeInQueue({
                      guid: ep.guid,
                      audioUrl: ep.audioUrl,
                      podcastTitle: ep.podcastTitle,
                      title: ep.title,
                    });
                    return (
                      <div
                        key={key}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:flex-nowrap"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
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
                            <p className="truncate text-sm font-semibold text-white">{ep.title}</p>
                            {ep.durationSec ? (
                              <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-400">
                                <Clock className="h-3 w-3" />
                                {formatDurationSec(ep.durationSec)}
                              </p>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleOpenEpisodeShowNotes(ep)}
                            title="View complete show notes"
                            className="inline-flex items-center gap-1 rounded-xl border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 hover:text-white"
                          >
                            <Maximize2 className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Notes</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleIngestSearchEpisode(ep, "play")}
                            className="inline-flex items-center gap-1 rounded-xl bg-indigo-500 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Play className="h-3.5 w-3.5 fill-current" />
                            )}
                            Play
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleIngestSearchEpisode(ep, "queue_next")}
                            title="Play Next (insert at top of Up Next)"
                            className="inline-flex items-center gap-1 rounded-xl border border-indigo-400/35 bg-indigo-500/10 px-2.5 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/20 disabled:opacity-50"
                          >
                            <ArrowUpToLine className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Next</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy || inQueue}
                            onClick={() => handleIngestSearchEpisode(ep, "queue_last")}
                            title="Play Last (append to end of Up Next)"
                            className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-50"
                          >
                            {inQueue ? <Check className="h-3.5 w-3.5" /> : <ListPlus className="h-3.5 w-3.5" />}
                            {inQueue ? "Queued" : "Last"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </section>
              )}

              {searchPodcasts.length === 0 &&
                searchEpisodes.length === 0 &&
                localMatches.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center text-xs text-slate-400">
                    No podcasts or episodes matched “{submittedQuery}”. Try another show name or
                    topic.
                  </div>
                )}
            </>
          )}
        </div>
      ) : (
        <>
          {/* Categories & Genres */}
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => {
              const selected = !activeTag && activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setActiveTag(null);
                    setActiveCategory(cat.id);
                  }}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    selected
                      ? "border-indigo-400 bg-indigo-500 text-white"
                      : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20 hover:text-white"
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Topic Tags */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Tag className="h-3.5 w-3.5 text-slate-500" />
            {QUICK_TAGS.map((tag) => {
              const selected = activeTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setActiveTag(selected ? null : tag)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                    selected
                      ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                      : "border-white/10 bg-black/30 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  #{tag}
                </button>
              );
            })}
          </div>

          {/* Podcast Grid */}
          {loadingBrowse ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {browsePodcasts.map((p) => {
                const isFollowed = Boolean(
                  p.feedUrl && followedFeedUrls.has(p.feedUrl.toLowerCase())
                );
                const isBusy = followingFeed === p.feedUrl;
                return (
                  <div
                    key={p.collectionId}
                    onClick={() => handleOpenCard(p)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleOpenCard(p);
                      }
                    }}
                    className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-2.5 transition hover:border-indigo-400/50 hover:bg-white/[0.05]"
                  >
                    <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-black/40">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={p.artworkUrl || "/icons/icon-192.png"}
                        alt={p.title}
                        className="h-full w-full object-cover transition group-hover:scale-[1.03]"
                      />
                      <button
                        type="button"
                        disabled={isBusy || isFollowed}
                        onClick={(e) => handleFollowCard(e, p)}
                        title={isFollowed ? "Following" : `Follow ${p.title}`}
                        aria-label={isFollowed ? "Following" : `Follow ${p.title}`}
                        className={`absolute right-2 bottom-2 flex h-9 w-9 items-center justify-center rounded-xl shadow-lg backdrop-blur-md transition ${
                          isFollowed
                            ? "bg-emerald-500 text-slate-950"
                            : "bg-indigo-500/90 text-white hover:bg-indigo-400"
                        }`}
                      >
                        {isBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : isFollowed ? (
                          <Check className="h-4 w-4" />
                        ) : (
                          <Plus className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <p className="mt-2 truncate text-xs font-semibold text-white">{p.title}</p>
                    <p className="truncate text-[11px] text-slate-400">{p.author}</p>
                    {p.genre && (
                      <span className="mt-1 inline-block w-fit rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-400">
                        {p.genre}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
      <ShowNotesModal
        data={popupNotes}
        loading={loadingPopupNotes}
        onClose={() => setPopupNotes(null)}
      />
    </div>
  );
}

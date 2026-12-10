"use client";

import React, { useEffect, useState } from "react";
import {
  Search,
  Rss,
  Flame,
  Plus,
  Check,
  Play,
  ListPlus,
  Loader2,
  Tag,
  Compass,
} from "lucide-react";
import { EpisodeRecord } from "@/lib/types";
import type { PodcastSearchResult } from "@/app/api/search/route";
import { SearchView } from "./SearchView";

interface DiscoverViewProps {
  onSelectEpisode: (episode: EpisodeRecord, seekToMs?: number) => void;
  onAddToQueue: (episode: EpisodeRecord) => void;
  isEpisodeInQueue: (candidate: {
    id?: string;
    guid?: string;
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
  onAddToQueue,
  isEpisodeInQueue,
  followedFeedUrls,
  onFollowPodcast,
}: DiscoverViewProps) {
  const [subMode, setSubMode] = useState<"browse" | "search">("browse");
  const [activeCategory, setActiveCategory] = useState("trending");
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [podcasts, setPodcasts] = useState<PodcastSearchResult[]>([]);
  const [loading, setLoading] = useState(true);

  const [rssUrl, setRssUrl] = useState("");
  const [addingRss, setAddingRss] = useState(false);
  const [rssMessage, setRssMessage] = useState<string | null>(null);
  const [followingFeed, setFollowingFeed] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const qs = activeTag
          ? `tag=${encodeURIComponent(activeTag)}`
          : `category=${encodeURIComponent(activeCategory)}`;
        const res = await fetch(`/api/discover?${qs}`);
        if (!res.ok) return;
        const data = (await res.json()) as { podcasts?: PodcastSearchResult[] };
        if (active) setPodcasts(Array.isArray(data.podcasts) ? data.podcasts : []);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeCategory, activeTag]);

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

  const handleFollowCard = async (p: PodcastSearchResult) => {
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

  return (
    <div className="space-y-5 pb-40">
      {/* Mode Switch + RSS Feed Input */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Compass className="h-4 w-4 text-sky-400" />
            <span>Discover</span>
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/40 p-1">
            <button
              type="button"
              onClick={() => setSubMode("browse")}
              title="Trending & Categories"
              aria-label="Trending & Categories"
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
                subMode === "browse"
                  ? "bg-indigo-500 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Flame className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setSubMode("search")}
              title="Search Podcasts & Transcripts"
              aria-label="Search Podcasts & Transcripts"
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
                subMode === "search"
                  ? "bg-indigo-500 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Search className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Direct RSS Feed Entry */}
        <form onSubmit={handleRssSubmit} className="mt-3 flex items-center gap-2">
          <div className="relative flex-1">
            <Rss className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="url"
              value={rssUrl}
              onChange={(e) => setRssUrl(e.target.value)}
              placeholder="Paste any RSS feed URL to follow & transcribe…"
              className="w-full rounded-xl border border-white/10 bg-black/40 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-indigo-400 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={addingRss || !rssUrl.trim()}
            title="Follow RSS feed"
            aria-label="Follow RSS feed"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500 text-white transition hover:bg-indigo-400 disabled:opacity-40"
          >
            {addingRss ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          </button>
        </form>
        {rssMessage && <p className="mt-1.5 text-[11px] text-emerald-300">{rssMessage}</p>}
      </section>

      {subMode === "search" ? (
        <SearchView
          onSelectEpisode={onSelectEpisode}
          onAddToQueue={onAddToQueue}
          isEpisodeInQueue={isEpisodeInQueue}
          followedFeedUrls={followedFeedUrls}
          onFollowPodcast={onFollowPodcast}
        />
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
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {podcasts.map((p) => {
                const isFollowed = Boolean(
                  p.feedUrl && followedFeedUrls.has(p.feedUrl.toLowerCase())
                );
                const isBusy = followingFeed === p.feedUrl;
                return (
                  <div
                    key={p.collectionId}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-2.5 transition hover:border-indigo-400/40"
                  >
                    <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-black/40">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={p.artworkUrl || "/icons/icon-192.png"}
                        alt={p.title}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        disabled={isBusy || isFollowed}
                        onClick={() => handleFollowCard(p)}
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
    </div>
  );
}

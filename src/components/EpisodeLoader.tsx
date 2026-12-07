"use client";

import React, { useState } from "react";
import {
  Rss,
  Sparkles,
  Play,
  FileText,
  Clock,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Radio,
} from "lucide-react";
import { EpisodeRecord, RssFeedEpisode, RssFeedResult } from "@/lib/types";
import { formatDurationSec } from "@/lib/time";

interface EpisodeLoaderProps {
  sampleEpisodes: EpisodeRecord[];
  activeEpisodeId?: string;
  onSelectEpisode: (episode: EpisodeRecord) => void;
  onAddToQueue?: (episode: EpisodeRecord) => void;
  isEpisodeInQueue?: (candidate: {
    id?: string;
    guid?: string;
    audioUrl?: string;
    podcastTitle?: string;
    title?: string;
  }) => boolean;
}

const QUICK_FEEDS = [
  {
    label: "The Ezra Klein Show",
    url: "https://feeds.simplecast.com/82FI35Px",
  },
];

export function EpisodeLoader({
  sampleEpisodes,
  activeEpisodeId,
  onSelectEpisode,
  onAddToQueue,
  isEpisodeInQueue,
}: EpisodeLoaderProps) {
  const [feedUrl, setFeedUrl] = useState("");
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [feedResult, setFeedResult] = useState<RssFeedResult | null>(null);
  const [ingestingGuid, setIngestingGuid] = useState<string | null>(null);
  const [ingestNotice, setIngestNotice] = useState<string | null>(null);

  async function fetchFeedByUrl(targetUrl: string) {
    const trimmed = targetUrl.trim();
    if (!trimmed) return;
    setFeedUrl(trimmed);
    setLoadingFeed(true);
    setFeedError(null);
    setIngestNotice(null);

    try {
      const res = await fetch("/api/rss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedUrl: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load RSS feed.");
      }
      setFeedResult(data as RssFeedResult);
    } catch (err) {
      setFeedError(err instanceof Error ? err.message : "Could not load RSS feed.");
    } finally {
      setLoadingFeed(false);
    }
  }

  async function handleFetchFeed(e: React.FormEvent) {
    e.preventDefault();
    await fetchFeedByUrl(feedUrl);
  }

  async function handleIngestRssEpisode(ep: RssFeedEpisode) {
    if (!feedResult) return;
    setIngestingGuid(ep.guid);
    setFeedError(null);
    setIngestNotice(null);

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
          podcastTitle: feedResult.podcastTitle,
          description: ep.description,
          pubDate: ep.pubDate,
          durationSec: ep.durationSec,
          artworkUrl: ep.artworkUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok && res.status !== 202) {
        throw new Error(data.error || "Failed to ingest episode.");
      }
      if (data.cached) {
        setIngestNotice("Loaded instantly from episode cache (SHA-256 deduplicated).");
      } else if (data.provider === "happyscribe_public") {
        setIngestNotice("Transcript fetched automatically from Happy Scribe public directory.");
      } else if (data.status === "happyscribe_pending") {
        setIngestNotice(
          data.happyScribe?.message ||
            "No RSS transcript found — submitted audio to Happy Scribe before Whisper."
        );
      } else if (data.status === "whisper_required") {
        setIngestNotice(
          data.whisperFallback?.message ||
            "No RSS or Happy Scribe transcript found — Cloud Run Whisper fallback required."
        );
      }
      onSelectEpisode(data.episode as EpisodeRecord);
    } catch (err) {
      setFeedError(err instanceof Error ? err.message : "Failed to ingest episode.");
    } finally {
      setIngestingGuid(null);
    }
  }

  return (
    <div className="space-y-6 pb-8">
      {/* RSS Feed Input Card */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex items-center gap-2 text-sm font-medium text-indigo-300">
          <Rss className="h-4 w-4" />
          <span>Load any Podcast RSS Feed</span>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Paste a Podcasting 2.0 RSS URL. Depthcasts automatically detects{" "}
          <code className="rounded bg-white/10 px-1 py-0.5 text-[11px] text-slate-200">
            &lt;podcast:transcript&gt;
          </code>{" "}
          tags (.vtt, .srt, .json) and deduplicates episodes via SHA-256.
        </p>

        <form onSubmit={handleFetchFeed} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            type="url"
            value={feedUrl}
            onChange={(e) => setFeedUrl(e.target.value)}
            placeholder="https://feeds.example.com/podcast.xml"
            className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loadingFeed || !feedUrl.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loadingFeed ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Parsing...
              </>
            ) : (
              <>
                <Radio className="h-4 w-4" />
                Parse Feed
              </>
            )}
          </button>
        </form>

        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">Quick load:</span>
          {QUICK_FEEDS.map((feed) => (
            <button
              key={feed.url}
              type="button"
              disabled={loadingFeed}
              onClick={() => fetchFeedByUrl(feed.url)}
              className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-2.5 py-1 text-[11px] font-medium text-indigo-200 transition hover:border-indigo-400 hover:bg-indigo-500/20 disabled:opacity-50"
            >
              <Rss className="h-3 w-3" />
              {feed.label}
            </button>
          ))}
        </div>

        {feedError && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{feedError}</span>
          </div>
        )}

        {ingestNotice && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>{ingestNotice}</span>
          </div>
        )}

        {feedResult && (
          <div className="mt-4 space-y-2.5 border-t border-white/10 pt-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">{feedResult.podcastTitle}</h3>
                <p className="text-xs text-slate-400">
                  {feedResult.episodes.length} episodes found
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFeedResult(null)}
                className="text-xs text-slate-400 hover:text-white"
              >
                Clear
              </button>
            </div>

            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {feedResult.episodes.map((ep) => {
                const isIngesting = ingestingGuid === ep.guid;
                return (
                  <button
                    key={ep.guid}
                    type="button"
                    disabled={Boolean(ingestingGuid)}
                    onClick={() => handleIngestRssEpisode(ep)}
                    className="flex w-full items-start justify-between gap-3 rounded-xl border border-white/10 bg-black/30 p-3 text-left transition hover:border-indigo-400/50 hover:bg-indigo-500/10 disabled:opacity-60"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-white">{ep.title}</p>
                      {ep.description && (
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-400">
                          {ep.description}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                        {ep.transcriptUrl ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                            <FileText className="h-3 w-3" />
                            Synced Transcript
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-300">
                            Happy Scribe → Whisper
                          </span>
                        )}
                        {ep.durationSec && (
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <Clock className="h-3 w-3" />
                            {formatDurationSec(ep.durationSec)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="shrink-0 pt-0.5">
                      {isIngesting ? (
                        <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
                      ) : (
                        <Play className="h-5 w-5 text-indigo-400" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Preloaded Demo Episodes */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold tracking-wide text-slate-200 uppercase">
              Instant Demo Episodes
            </h2>
          </div>
          <span className="text-xs text-slate-400">Timestamped transcripts included</span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {sampleEpisodes.map((ep) => {
            const isActive = ep.id === activeEpisodeId;
            return (
              <button
                key={ep.id}
                type="button"
                onClick={() => onSelectEpisode(ep)}
                className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition ${
                  isActive
                    ? "border-indigo-400 bg-indigo-500/15 shadow-lg shadow-indigo-500/10"
                    : "border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.06]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-semibold tracking-wider text-indigo-300 uppercase">
                      {ep.podcastTitle}
                    </span>
                    <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-300">
                      {formatDurationSec(ep.durationSec)}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-semibold text-white group-hover:text-indigo-200">
                    {ep.title}
                  </h3>
                  {ep.description && (
                    <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-slate-400">
                      {ep.description}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs">
                  {ep.segments.length > 0 ? (
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <FileText className="h-3.5 w-3.5" />
                      {ep.segments.length} segments
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <Radio className="h-3.5 w-3.5" />
                      Live RSS Audio
                    </span>
                  )}
                  <div className="flex items-center gap-2">
                    {onAddToQueue && (() => {
                      const alreadyInQueue = Boolean(isEpisodeInQueue?.(ep));
                      return (
                        <button
                          type="button"
                          disabled={alreadyInQueue}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!alreadyInQueue) onAddToQueue(ep);
                          }}
                          className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${
                            alreadyInQueue
                              ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                              : "border-white/15 bg-white/5 text-slate-300 hover:border-indigo-400 hover:text-white"
                          }`}
                        >
                          {alreadyInQueue ? "In Next Up" : "+ Next Up"}
                        </button>
                      );
                    })()}
                    <span className="inline-flex items-center gap-1 font-medium text-indigo-300 group-hover:text-indigo-200">
                      {isActive ? "Now Playing" : "Listen"}
                      <Play className="h-3.5 w-3.5 fill-current" />
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

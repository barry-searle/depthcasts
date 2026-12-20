"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  User,
  BookmarkCheck,
  Download,
  BarChart3,
  Clock,
  Sparkles,
  Activity,
  Library,
  Settings,
  Smartphone,
  Shield,
  LogOut,
  History,
  Search,
  HardDrive,
  Pin,
  PinOff,
  Trash2,
  RefreshCw,
  CheckCircle2,
  Play,
  RotateCcw,
  Bookmark,
  X,
} from "lucide-react";
import { EpisodeRecord } from "@/lib/types";
import { formatDurationSec } from "@/lib/time";
import { formatBytes, OfflineStorageSummary } from "@/lib/offline-cache";
import type { ListenedEpisodeEntry } from "./NextUpView";
import {
  TranscriptStatusBadge,
  deriveTranscriptBadgeState,
} from "./TranscriptStatusBadge";

type HistoryFilter = "all" | "completed" | "in_progress" | "unpacks" | "pinned";

interface ProfileViewProps {
  followedCount: number;
  episodes: EpisodeRecord[];
  queueCount: number;
  playedCount: number;
  totalListeningSec: number;
  unpackTurnCount: number;
  listenedEpisodes: ListenedEpisodeEntry[];
  offlineSummary?: OfflineStorageSummary | null;
  offlinePinnedIds?: Set<string>;
  onRefreshOfflineCache?: () => Promise<void>;
  onClearUnpinnedCache?: () => Promise<void>;
  onRequestPersistentStorage?: () => Promise<void>;
  onToggleKeepOffline?: (episode: EpisodeRecord) => void;
  onPlayEpisode?: (episode: EpisodeRecord) => void;
  onUnpackEpisode?: (episode: EpisodeRecord) => void;
  onOpenListeningSummary?: (episode: EpisodeRecord) => void;
  onUndoCompleted?: (episode: EpisodeRecord) => void;
  onOpenAdvancedTab: (tab: "sentiment" | "library" | "settings") => void;
}

function formatListeningDuration(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  if (safe < 60) return `${safe}s`;
  const totalMin = Math.floor(safe / 60);
  if (totalMin < 60) return `${totalMin}m`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

function formatDateLabel(raw?: string): string {
  if (!raw) return "Recently";
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) return raw;
  return new Date(ts).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

interface CurrentUserInfo {
  email: string;
  name?: string;
  level: "admin" | "user";
}

export function ProfileView({
  followedCount,
  episodes,
  queueCount,
  playedCount,
  totalListeningSec,
  unpackTurnCount,
  listenedEpisodes,
  offlineSummary,
  offlinePinnedIds = new Set(),
  onRefreshOfflineCache,
  onClearUnpinnedCache,
  onRequestPersistentStorage,
  onToggleKeepOffline,
  onPlayEpisode,
  onUnpackEpisode,
  onOpenListeningSummary,
  onUndoCompleted,
  onOpenAdvancedTab,
}: ProfileViewProps) {
  const [userInfo, setUserInfo] = useState<CurrentUserInfo | null>(null);
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("all");
  const [busyCacheAction, setBusyCacheAction] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/admin/auth/me");
        if (!res.ok) return;
        const data = (await res.json()) as {
          currentUser?: CurrentUserInfo | null;
          user?: CurrentUserInfo | null;
        };
        if (active) setUserInfo(data.currentUser || data.user || null);
      } catch {
        // ignore
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const downloadedCount = episodes.filter(
    (e) => e.segments.length > 0 || e.transcriptStatus === "ready"
  ).length;
  const formattedListeningTime = formatListeningDuration(totalListeningSec);

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return listenedEpisodes.filter((entry) => {
      if (historyFilter === "completed" && !entry.isPlayed) return false;
      if (historyFilter === "in_progress" && entry.isPlayed) return false;
      if (historyFilter === "unpacks" && entry.questionCount <= 0 && entry.bookmarkCount <= 0) {
        return false;
      }
      if (historyFilter === "pinned" && !offlinePinnedIds.has(entry.episode.id)) {
        return false;
      }
      if (!q) return true;
      const hay = `${entry.episode.title} ${entry.episode.podcastTitle} ${
        entry.episode.description || ""
      }`.toLowerCase();
      return hay.includes(q);
    });
  }, [historyFilter, historyQuery, listenedEpisodes, offlinePinnedIds]);

  const unpackLogs = useMemo(
    () => listenedEpisodes.filter((e) => e.questionCount > 0 || e.bookmarkCount > 0),
    [listenedEpisodes]
  );

  const handleSignOut = async () => {
    await fetch("/api/admin/auth/logout", { method: "POST" }).catch(() => {});
    window.location.href = "/login";
  };

  const runCacheAction = async (key: string, fn?: () => Promise<void>) => {
    if (!fn) return;
    setBusyCacheAction(key);
    try {
      await fn();
    } finally {
      setBusyCacheAction(null);
    }
  };

  const quotaPct =
    offlineSummary && offlineSummary.quotaBytes > 0
      ? Math.min(100, Math.round((offlineSummary.usageBytes / offlineSummary.quotaBytes) * 1000) / 10)
      : 0;

  return (
    <div className="space-y-5 pb-40">
      {/* User Identity Card */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-400 text-white shadow-lg">
              <User className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                {userInfo?.name || "Depthcasts Listener"}
              </h2>
              <p className="text-xs text-slate-400">
                {userInfo?.email || "Signed in via local session"}
              </p>
              {userInfo?.level && (
                <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-semibold text-indigo-200 uppercase">
                  <Shield className="h-3 w-3" />
                  {userInfo.level}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            title="Sign out"
            aria-label="Sign out"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-400/30 bg-rose-500/10 text-rose-200 transition hover:bg-rose-500/25"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>

        {/* Core Stats */}
        <div className="mt-5 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-white/10 bg-black/30 p-3 text-center">
            <BookmarkCheck className="mx-auto h-4 w-4 text-indigo-300" />
            <p className="mt-1.5 text-xl font-bold text-white">{followedCount}</p>
            <p className="text-[11px] text-slate-400">Followed</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 p-3 text-center">
            <Download className="mx-auto h-4 w-4 text-emerald-300" />
            <p className="mt-1.5 text-xl font-bold text-white">{downloadedCount}</p>
            <p className="text-[11px] text-slate-400">Unpack Ready</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 p-3 text-center">
            <Clock className="mx-auto h-4 w-4 text-sky-300" />
            <p className="mt-1.5 text-xl font-bold text-white">{queueCount}</p>
            <p className="text-[11px] text-slate-400">Up Next</p>
          </div>
        </div>
      </section>

      {/* Listening Analytics */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-sky-300">
          <BarChart3 className="h-4 w-4" />
          <span>Listening Analytics</span>
        </div>

        <div className="mt-3.5 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <p className="text-[11px] text-slate-400">Listening Time</p>
            <p className="mt-1 text-lg font-bold text-white">{formattedListeningTime}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <p className="text-[11px] text-slate-400">Completed</p>
            <p className="mt-1 text-lg font-bold text-white">{playedCount}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <p className="flex items-center gap-1 text-[11px] text-slate-400">
              <Sparkles className="h-3 w-3 text-amber-300" />
              Unpacks
            </p>
            <p className="mt-1 text-lg font-bold text-white">{unpackTurnCount}</p>
          </div>
        </div>
      </section>

      {/* Full Chronological Listening History (Unbounded, Searchable & Filterable) */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
            <History className="h-4 w-4" />
            <span>Listening History</span>
          </div>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-slate-300">
            {filteredHistory.length} of {listenedEpisodes.length} episode
            {listenedEpisodes.length === 1 ? "" : "s"}
          </span>
        </div>

        {/* Search & Filter Controls */}
        <div className="mt-3 space-y-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder="Search history by episode, podcast, or topic…"
              className="w-full rounded-xl border border-white/10 bg-black/40 py-2 pl-9 pr-8 text-xs text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
            />
            {historyQuery && (
              <button
                type="button"
                onClick={() => setHistoryQuery("")}
                aria-label="Clear history search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: "All" },
                { id: "completed", label: "Completed" },
                { id: "in_progress", label: "In Progress" },
                { id: "unpacks", label: "Has Unpacks" },
                { id: "pinned", label: "Pinned Offline" },
              ] as Array<{ id: HistoryFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setHistoryFilter(f.id)}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  historyFilter === f.id
                    ? "bg-indigo-500 text-white"
                    : "border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-white/15 bg-black/25 p-5 text-center text-xs text-slate-400">
            {listenedEpisodes.length === 0
              ? "Your full chronological listening history will appear here as you play, Unpack, or complete episodes."
              : "No episodes match your current search or filter."}
          </div>
        ) : (
          <div className="mt-4 max-h-[28rem] space-y-2.5 overflow-y-auto pr-1">
            {filteredHistory.map((entry) => {
              const { episode: ep } = entry;
              const badgeState = deriveTranscriptBadgeState({
                segmentCount: ep.segments.length,
                transcriptStatus: ep.transcriptStatus,
              });
              const isPinned = offlinePinnedIds.has(ep.id);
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
                      onClick={() => onPlayEpisode?.(ep)}
                      className="h-12 w-12 shrink-0 cursor-pointer rounded-xl object-cover ring-1 ring-white/10"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-semibold tracking-wider text-indigo-300 uppercase">
                        {ep.podcastTitle}
                      </p>
                      <h3 className="truncate text-sm font-semibold text-white">{ep.title}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        <TranscriptStatusBadge
                          state={badgeState}
                          segmentCount={ep.segments.length}
                          compact
                        />
                        <span>{formatDateLabel(entry.lastListenedAt)}</span>
                        {entry.isPlayed && (
                          <span className="inline-flex items-center gap-0.5 text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            Completed
                          </span>
                        )}
                        {entry.listenedSec && entry.listenedSec > 0 ? (
                          <span>{formatDurationSec(entry.listenedSec)}</span>
                        ) : null}
                        {entry.bookmarkCount > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-amber-200">
                            <Bookmark className="h-3 w-3" />
                            {entry.bookmarkCount}
                          </span>
                        )}
                        {entry.questionCount > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-indigo-200">
                            <Sparkles className="h-3 w-3" />
                            {entry.questionCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {onPlayEpisode && (
                      <button
                        type="button"
                        onClick={() => onPlayEpisode(ep)}
                        title="Play / Resume"
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-200 transition hover:bg-indigo-500 hover:text-white"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </button>
                    )}
                    {onUnpackEpisode && (
                      <button
                        type="button"
                        onClick={() => onUnpackEpisode(ep)}
                        title="Open Unpack"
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
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/15"
                      >
                        Summary
                      </button>
                    )}
                    {entry.isPlayed && onUndoCompleted && (
                      <button
                        type="button"
                        onClick={() => onUndoCompleted(ep)}
                        title="Mark unplayed & restore to Up Next"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/15 hover:text-white"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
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
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Unpack Logs Summary */}
      {unpackLogs.length > 0 && (
        <section className="rounded-2xl border border-amber-400/20 bg-amber-500/[0.04] p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
              <Sparkles className="h-4 w-4" />
              <span>Unpack Logs &amp; Bookmarks</span>
            </div>
            <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] text-amber-200">
              {unpackLogs.length} episode{unpackLogs.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="mt-3 space-y-2">
            {unpackLogs.slice(0, 8).map((entry) => (
              <div
                key={entry.episode.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/30 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-white">
                    {entry.episode.title}
                  </p>
                  <p className="truncate text-[11px] text-slate-400">
                    {entry.episode.podcastTitle} · {entry.questionCount} Unpack Q&amp;A ·{" "}
                    {entry.bookmarkCount} bookmarks
                  </p>
                </div>
                {onOpenListeningSummary && (
                  <button
                    type="button"
                    onClick={() => onOpenListeningSummary(entry.episode)}
                    className="shrink-0 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    Review
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Offline PWA Storage & Cache Management */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-indigo-300">
            <HardDrive className="h-4 w-4" />
            <span>Offline Cache (Audio + Transcripts)</span>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
              offlineSummary?.persisted
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-white/10 text-slate-300"
            }`}
          >
            {offlineSummary?.persisted ? "Persistent Storage Active" : "Standard Storage"}
          </span>
        </div>

        <p className="mt-1 text-xs text-slate-400">
          Automatically pre-caches audio and transcripts for your active episode + next 2 episodes
          in Up Next, and auto-evicts unpinned completed episodes.
        </p>

        <div className="mt-3.5 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <p className="text-[11px] text-slate-400">Browser Storage</p>
            <p className="mt-1 text-sm font-bold text-white">
              {offlineSummary ? formatBytes(offlineSummary.usageBytes) : "—"}
            </p>
            {offlineSummary && offlineSummary.quotaBytes > 0 && (
              <p className="text-[10px] text-slate-500">
                {quotaPct}% of {formatBytes(offlineSummary.quotaBytes)}
              </p>
            )}
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <p className="text-[11px] text-slate-400">Cached Offline</p>
            <p className="mt-1 text-sm font-bold text-white">
              {offlineSummary?.cachedEpisodes.length ?? 0} eps
            </p>
            <p className="text-[10px] text-slate-500">
              {offlineSummary?.audioCachedCount ?? 0} with audio
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <p className="text-[11px] text-slate-400">Pinned Offline</p>
            <p className="mt-1 text-sm font-bold text-sky-300">
              {offlineSummary?.pinnedCount ?? 0} eps
            </p>
            <p className="text-[10px] text-slate-500">Protected</p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {!offlineSummary?.persisted && onRequestPersistentStorage && (
            <button
              type="button"
              disabled={busyCacheAction !== null}
              onClick={() => runCacheAction("persist", onRequestPersistentStorage)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
            >
              <Shield className="h-3.5 w-3.5" />
              Enable Persistent Storage
            </button>
          )}
          {onRefreshOfflineCache && (
            <button
              type="button"
              disabled={busyCacheAction !== null}
              onClick={() => runCacheAction("refresh", onRefreshOfflineCache)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${busyCacheAction === "refresh" ? "animate-spin" : ""}`}
              />
              Pre-cache Next 2 Up Next
            </button>
          )}
          {onClearUnpinnedCache && (
            <button
              type="button"
              disabled={busyCacheAction !== null}
              onClick={() => runCacheAction("clear", onClearUnpinnedCache)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Unpinned Cache
            </button>
          )}
        </div>

        {offlineSummary && offlineSummary.cachedEpisodes.length > 0 && (
          <div className="mt-3.5 space-y-1.5 border-t border-white/10 pt-3">
            <p className="text-[11px] font-semibold text-slate-400 uppercase">
              Cached Episodes
            </p>
            {offlineSummary.cachedEpisodes.map((cached) => {
              const epRecord = episodes.find((e) => e.id === cached.episodeId);
              return (
                <div
                  key={cached.episodeId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-black/30 px-2.5 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-white">{cached.title}</p>
                    <p className="truncate text-[10px] text-slate-400">
                      {cached.podcastTitle} · {cached.segments.length} segments ·{" "}
                      {cached.audioCached
                        ? cached.audioBytes
                          ? `Audio ${formatBytes(cached.audioBytes)}`
                          : "Audio cached"
                        : "Transcript only"}
                    </p>
                  </div>
                  {epRecord && onToggleKeepOffline && (
                    <button
                      type="button"
                      onClick={() => onToggleKeepOffline(epRecord)}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold ${
                        cached.pinned
                          ? "border-sky-400/40 bg-sky-500/15 text-sky-200"
                          : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                      }`}
                    >
                      {cached.pinned ? (
                        <>
                          <PinOff className="h-3 w-3" />
                          Pinned
                        </>
                      ) : (
                        <>
                          <Pin className="h-3 w-3" />
                          Pin
                        </>
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Advanced Tools Quick Square Icons */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
          Advanced &amp; Tools
        </p>
        <div className="mt-3 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onOpenAdvancedTab("sentiment")}
            title="Sentiment Analysis"
            aria-label="Sentiment Analysis"
            className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-200 transition hover:bg-emerald-500/25"
          >
            <Activity className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => onOpenAdvancedTab("library")}
            title="Feeds & Samples"
            aria-label="Feeds & Samples"
            className="flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-400/30 bg-indigo-500/15 text-indigo-200 transition hover:bg-indigo-500/25"
          >
            <Library className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => onOpenAdvancedTab("settings")}
            title="Voice & Settings"
            aria-label="Voice & Settings"
            className="flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-400/30 bg-sky-500/15 text-sky-200 transition hover:bg-sky-500/25"
          >
            <Settings className="h-5 w-5" />
          </button>
          <Link
            href="/android-preview"
            title="Android Pixel Mockup"
            aria-label="Android Pixel Mockup"
            className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/5 text-slate-200 transition hover:bg-white/15"
          >
            <Smartphone className="h-5 w-5" />
          </Link>
          {userInfo?.level === "admin" && (
            <Link
              href="/admin"
              title="Admin Console"
              aria-label="Admin Console"
              className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/30 bg-amber-500/15 text-amber-200 transition hover:bg-amber-500/25"
            >
              <Shield className="h-5 w-5" />
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}

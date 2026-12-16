"use client";

import React, { useEffect, useState } from "react";
import {
  X,
  Clock,
  Calendar,
  MessageSquareQuote,
  Bookmark,
  Sparkles,
  Loader2,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertTriangle,
  Scale,
  Flame,
  Play,
  RefreshCw,
  Flag,
  BarChart3,
} from "lucide-react";
import type {
  EpisodeBookmark,
  ListeningSummaryResult,
  PodcastHotspot,
} from "@/lib/bookmark-store";
import type { DailyListeningEntry } from "@/lib/listening-history-store";
import { formatTimeMs } from "@/lib/time";
import { EpisodeRecord } from "@/lib/types";

interface ListeningSummaryModalProps {
  episode: EpisodeRecord | null;
  onClose: () => void;
  onJumpToTimestamp?: (episode: EpisodeRecord, timestampMs: number) => void;
}

interface SummaryApiResponse {
  episodeId: string;
  podcastTitle: string;
  episodeTitle: string;
  artworkUrl?: string;
  firstListenedAt: string | null;
  lastListenedAt: string | null;
  completedAt: string | null;
  furthestPositionMs: number;
  listenedSec: number;
  durationSec: number;
  dailyListening: DailyListeningEntry[];
  questionCount: number;
  bookmarkCount: number;
  bookmarks: EpisodeBookmark[];
  hotspots: PodcastHotspot[];
  summary: ListeningSummaryResult | null;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "Not recorded yet";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "Not recorded yet";
    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function formatShortDay(dateKey: string): string {
  const parts = dateKey.split("-");
  if (parts.length !== 3) return dateKey;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatMinutesLabel(minutes: number, sec: number): string {
  if (sec > 0 && minutes < 0.1) return "<0.1m";
  return `${minutes % 1 === 0 ? minutes.toFixed(0) : minutes.toFixed(1)}m`;
}

function formatListeningLength(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  if (safe === 0) return "< 1m";
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export function ListeningSummaryModal({
  episode,
  onClose,
  onJumpToTimestamp,
}: ListeningSummaryModalProps) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<SummaryApiResponse | null>(null);
  const [summary, setSummary] = useState<ListeningSummaryResult | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedBookmarkIds, setExpandedBookmarkIds] = useState<Set<string>>(new Set());
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  useEffect(() => {
    if (!episode) return;
    let active = true;
    setLoading(true);
    setError(null);
    setData(null);
    setSummary(null);
    setExpandedBookmarkIds(new Set());

    (async () => {
      try {
        const res = await fetch(
          `/api/listening-summary?episodeId=${encodeURIComponent(episode.id)}`
        );
        const json = (await res.json()) as SummaryApiResponse & { error?: string };
        if (!res.ok) throw new Error(json.error || "Failed to load listening summary.");
        if (!active) return;
        setData(json);
        setSummary(json.summary || null);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Could not load summary details.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [episode]);

  if (!episode) return null;

  const toggleBookmarkExpanded = (id: string) => {
    setExpandedBookmarkIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSummarize = async (forceRefresh = false) => {
    setSummarizing(true);
    setError(null);
    try {
      const res = await fetch("/api/listening-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ episodeId: episode.id, forceRefresh }),
      });
      const json = (await res.json()) as { summary?: ListeningSummaryResult; error?: string };
      if (!res.ok || !json.summary) {
        throw new Error(json.error || "Failed to generate summary.");
      }
      setSummary(json.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Summary generation failed.");
    } finally {
      setSummarizing(false);
    }
  };

  const bookmarks = data?.bookmarks || [];
  const hotspots = (data?.hotspots || []).filter((h) => h.count > 1);
  const dailyListening = data?.dailyListening || [];
  const furthestMs = data?.furthestPositionMs || 0;
  const durationMsTotal = (data?.durationSec || episode.durationSec || 0) * 1000;
  const furthestPct =
    durationMsTotal > 0 ? Math.min(100, Math.round((furthestMs / durationMsTotal) * 100)) : 0;
  const maxDailyMin = Math.max(
    1,
    ...dailyListening.map((d) => (d.listenedMinutes > 0 ? d.listenedMinutes : d.listenedSec / 60))
  );
  const activeDayEntry =
    dailyListening.find((d) => d.date === selectedDayKey) ||
    (dailyListening.length > 0 ? dailyListening[dailyListening.length - 1] : null);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Listening Summary for ${episode.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-white/15 bg-[#0e121b] shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 bg-[#121726] p-4 sm:p-5">
          <div className="flex min-w-0 items-center gap-3.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={episode.artworkUrl || "/icons/icon-192.png"}
              alt={episode.podcastTitle}
              className="h-14 w-14 shrink-0 rounded-2xl object-cover ring-1 ring-white/15"
            />
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold tracking-wider text-indigo-300 uppercase">
                <Sparkles className="h-3 w-3 text-amber-400" />
                Listening Summary
              </span>
              <h2 className="truncate text-base font-bold text-white sm:text-lg">
                {episode.title}
              </h2>
              <p className="truncate text-xs text-slate-400">{episode.podcastTitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close listening summary"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
              Loading your listening session &amp; bookmarks...
            </div>
          ) : (
            <>
              {error && (
                <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                  {error}
                </div>
              )}

              {/* Listening Metrics Strip */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                    <Calendar className="h-3.5 w-3.5 text-indigo-300" />
                    When Listened
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-white">
                    {formatDateTime(data?.completedAt || data?.lastListenedAt || null)}
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                    <Flag className="h-3.5 w-3.5 text-emerald-300" />
                    Furthest Point
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-1">
                    <button
                      type="button"
                      disabled={!onJumpToTimestamp || furthestMs <= 0}
                      onClick={() => {
                        if (onJumpToTimestamp && furthestMs > 0) {
                          onJumpToTimestamp(episode, furthestMs);
                          onClose();
                        }
                      }}
                      title={
                        furthestMs > 0
                          ? `Jump to furthest point (${formatTimeMs(furthestMs)})`
                          : "No playback position recorded yet"
                      }
                      className="font-mono text-base font-bold text-white transition hover:text-emerald-300 disabled:cursor-default disabled:hover:text-white"
                    >
                      {formatTimeMs(furthestMs)}
                    </button>
                    {durationMsTotal > 0 && (
                      <span className="text-[11px] font-semibold text-emerald-300">
                        {furthestPct}%
                      </span>
                    )}
                  </div>
                  {durationMsTotal > 0 && (
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                        style={{ width: `${furthestPct}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                    <Clock className="h-3.5 w-3.5 text-sky-300" />
                    Time Taken
                  </div>
                  <p className="mt-1.5 text-base font-bold text-white">
                    {formatListeningLength(data?.listenedSec || 0)}
                    {data?.durationSec ? (
                      <span className="ml-1 text-xs font-normal text-slate-400">
                        / {formatListeningLength(data.durationSec)}
                      </span>
                    ) : null}
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                    <MessageSquareQuote className="h-3.5 w-3.5 text-amber-300" />
                    Questions Asked
                  </div>
                  <p className="mt-1.5 text-base font-bold text-white">
                    {data?.questionCount || 0}
                    <span className="ml-1.5 text-xs font-normal text-slate-400">
                      ({bookmarks.length} bookmark{bookmarks.length === 1 ? "" : "s"})
                    </span>
                  </p>
                </div>
              </div>

              {/* Minutes Listened Per Day Histogram (from Firestore daily_listening collection) */}
              <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-sky-300 uppercase">
                    <BarChart3 className="h-3.5 w-3.5" />
                    Minutes Listened Per Day
                  </h3>
                  {dailyListening.length > 0 && (
                    <span className="text-[11px] text-slate-400">
                      {dailyListening.length} active day{dailyListening.length === 1 ? "" : "s"}
                    </span>
                  )}
                </div>

                {dailyListening.length === 0 ? (
                  <p className="mt-3 rounded-xl border border-dashed border-white/10 bg-black/25 p-4 text-center text-xs text-slate-400">
                    Daily listening histogram will appear here once you complete or pause a
                    listening session for this episode.
                  </p>
                ) : (
                  <>
                    <div
                      className="mt-4 flex h-36 items-end gap-2 overflow-x-auto rounded-xl border border-white/5 bg-black/30 px-3 pt-6 pb-2.5"
                      role="img"
                      aria-label="Histogram of minutes listened per day for this episode"
                    >
                      {dailyListening.map((day) => {
                        const mins =
                          day.listenedMinutes > 0 ? day.listenedMinutes : day.listenedSec / 60;
                        const heightPct = Math.max(
                          day.listenedSec > 0 ? 14 : 6,
                          Math.round((mins / maxDailyMin) * 100)
                        );
                        const isSelected = activeDayEntry?.date === day.date;

                        return (
                          <button
                            key={day.date}
                            type="button"
                            onClick={() => setSelectedDayKey(day.date)}
                            onMouseEnter={() => setSelectedDayKey(day.date)}
                            title={`${formatShortDay(day.date)}: ${formatMinutesLabel(day.listenedMinutes, day.listenedSec)} (${day.sessionCount} session${day.sessionCount === 1 ? "" : "s"})`}
                            className="group flex h-full min-w-[3.25rem] flex-1 flex-col items-center justify-end gap-1 focus:outline-none"
                          >
                            <span
                              className={`font-mono text-[10px] font-semibold transition ${
                                isSelected ? "text-cyan-200" : "text-slate-400 group-hover:text-white"
                              }`}
                            >
                              {formatMinutesLabel(day.listenedMinutes, day.listenedSec)}
                            </span>
                            <div className="flex w-full flex-1 items-end justify-center">
                              <div
                                className={`w-full max-w-[2.5rem] rounded-t-lg transition-all ${
                                  isSelected
                                    ? "bg-gradient-to-t from-indigo-500 via-sky-400 to-cyan-300 shadow-lg shadow-cyan-500/25 ring-1 ring-cyan-200/60"
                                    : "bg-gradient-to-t from-indigo-500/70 to-sky-400/75 group-hover:from-indigo-400 group-hover:to-cyan-300"
                                }`}
                                style={{ height: `${heightPct}%` }}
                              />
                            </div>
                            <span
                              className={`text-[10px] font-medium ${
                                isSelected ? "text-white" : "text-slate-400"
                              }`}
                            >
                              {formatShortDay(day.date)}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {activeDayEntry && (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/25 px-3 py-2 text-[11px] text-slate-300">
                        <span>
                          <strong className="text-white">{formatShortDay(activeDayEntry.date)}</strong>
                          {" · "}
                          {formatMinutesLabel(
                            activeDayEntry.listenedMinutes,
                            activeDayEntry.listenedSec
                          )}{" "}
                          listened ({activeDayEntry.sessionCount} session
                          {activeDayEntry.sessionCount === 1 ? "" : "s"})
                        </span>
                        {activeDayEntry.furthestPositionMs > 0 && (
                          <span className="font-mono text-emerald-300">
                            Furthest: {formatTimeMs(activeDayEntry.furthestPositionMs)}
                          </span>
                        )}
                      </div>
                    )}
                  </>
                )}
              </section>

              {/* Associated Bookmarks (Click Unpack bookmarks to reveal full Q&A) */}
              <section>
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-300 uppercase">
                    <Bookmark className="h-3.5 w-3.5 text-amber-300" />
                    Associated Bookmarks &amp; Unpack Q&amp;As ({bookmarks.length})
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    Tap an Unpack pill to view Q&amp;A
                  </span>
                </div>

                {bookmarks.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/10 bg-black/25 p-5 text-center text-xs text-slate-400">
                    No bookmarks saved for this episode yet. Click the bookmark button on any
                    segment or ask an <strong>Unpack</strong> question while listening.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {bookmarks.map((bm) => {
                      const isUnpack = bm.attribute === "Unpack";
                      const isExpanded = expandedBookmarkIds.has(bm.id);

                      return (
                        <div
                          key={bm.id}
                          className={`rounded-2xl border transition ${
                            isUnpack
                              ? "border-amber-400/30 bg-amber-500/[0.06]"
                              : "border-white/10 bg-white/[0.025]"
                          }`}
                        >
                          <div className="flex items-start gap-2.5 p-3">
                            <button
                              type="button"
                              onClick={() => (isUnpack ? toggleBookmarkExpanded(bm.id) : undefined)}
                              className={`min-w-0 flex-1 text-left ${
                                isUnpack ? "cursor-pointer" : "cursor-default"
                              }`}
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-200">
                                  {formatTimeMs(bm.timestampMs)}
                                </span>
                                {isUnpack ? (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                                    <Sparkles className="h-3 w-3" />
                                    Unpack
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                                    <Bookmark className="h-3 w-3" />
                                    Bookmark
                                  </span>
                                )}
                                {isUnpack && (
                                  <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-amber-200/90">
                                    {isExpanded ? "Hide Q&A" : "Show Q&A"}
                                    {isExpanded ? (
                                      <ChevronUp className="h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    )}
                                  </span>
                                )}
                              </div>

                              {isUnpack && bm.question ? (
                                <p className="mt-1.5 text-xs font-semibold text-white">
                                  “{bm.question}”
                                </p>
                              ) : bm.segmentText ? (
                                <p className="mt-1.5 line-clamp-2 text-xs text-slate-300">
                                  “{bm.segmentText}”
                                </p>
                              ) : null}
                            </button>

                            {onJumpToTimestamp && (
                              <button
                                type="button"
                                onClick={() => {
                                  onJumpToTimestamp(episode, bm.timestampMs);
                                  onClose();
                                }}
                                title={`Jump to ${formatTimeMs(bm.timestampMs)}`}
                                aria-label={`Jump to ${formatTimeMs(bm.timestampMs)}`}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-200 transition hover:bg-indigo-500 hover:text-white"
                              >
                                <Play className="h-3.5 w-3.5 fill-current" />
                              </button>
                            )}
                          </div>

                          {/* Expanded Unpack Question & Agent Answer */}
                          {isUnpack && isExpanded && (
                            <div className="space-y-2.5 border-t border-amber-400/20 bg-black/30 px-3.5 py-3 text-xs">
                              {bm.segmentText && (
                                <p className="border-l-2 border-indigo-400/50 pl-2.5 text-[11px] italic text-slate-400">
                                  Context: “{bm.segmentText}”
                                </p>
                              )}
                              <div>
                                <p className="text-[10px] font-bold tracking-wider text-amber-300 uppercase">
                                  Your Question
                                </p>
                                <p className="mt-0.5 text-slate-100">{bm.question}</p>
                              </div>
                              <div>
                                <p className="text-[10px] font-bold tracking-wider text-indigo-300 uppercase">
                                  Agent Response
                                </p>
                                <p className="mt-0.5 whitespace-pre-wrap leading-relaxed text-slate-200">
                                  {bm.response || "(No response recorded)"}
                                </p>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Podcast-level Highly Bookmarked Hotspots (podcast -> bookmark hierarchy) */}
              {hotspots.length > 0 && (
                <section className="rounded-2xl border border-white/10 bg-white/[0.025] p-3.5">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-orange-300 uppercase">
                    <Flame className="h-3.5 w-3.5" />
                    Highly Bookmarked Moments in This Episode
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {hotspots.map((h) => (
                      <button
                        key={h.bucketSec}
                        type="button"
                        onClick={() => {
                          if (onJumpToTimestamp) {
                            onJumpToTimestamp(episode, h.timestampMs);
                            onClose();
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-orange-400/30 bg-orange-500/10 px-2.5 py-1 text-[11px] font-medium text-orange-200 transition hover:bg-orange-500/20"
                      >
                        <span className="font-mono">{formatTimeMs(h.timestampMs)}</span>
                        <span>· {h.count} saves</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* AI Thesis & Perspective-Shift Synthesis Result */}
              {summary && (
                <section className="space-y-3 rounded-2xl border border-indigo-400/35 bg-gradient-to-br from-indigo-500/15 via-[#131829] to-sky-500/10 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-indigo-200 uppercase">
                      <Sparkles className="h-4 w-4 text-amber-300" />
                      Thesis &amp; Perspective Shift
                    </h3>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                        summary.verdict === "validated"
                          ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40"
                          : summary.verdict === "poked_holes"
                            ? "bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/40"
                            : "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/40"
                      }`}
                    >
                      {summary.verdict === "validated" ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : summary.verdict === "poked_holes" ? (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      ) : (
                        <Scale className="h-3.5 w-3.5" />
                      )}
                      {summary.verdictLabel}
                    </span>
                  </div>

                  <div>
                    <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Podcast Thesis
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-100 sm:text-sm">
                      {summary.thesis}
                    </p>
                  </div>

                  <div>
                    <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      What You Discovered &amp; Your Perspective Shift
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-200 sm:text-sm">
                      {summary.perspectiveShift}
                    </p>
                  </div>

                  <div>
                    <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Did You Validate or Poke Holes — and Where?
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-200 sm:text-sm">
                      {summary.verdictExplanation}
                    </p>
                  </div>

                  {summary.keyMoments.length > 0 && (
                    <div className="border-t border-white/10 pt-2.5">
                      <p className="mb-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                        Key Turning Points
                      </p>
                      <div className="space-y-1.5">
                        {summary.keyMoments.map((m, idx) => (
                          <button
                            key={`${m.timestampMs}-${idx}`}
                            type="button"
                            onClick={() => {
                              if (onJumpToTimestamp) {
                                onJumpToTimestamp(episode, m.timestampMs);
                                onClose();
                              }
                            }}
                            className="flex w-full items-start gap-2 rounded-xl border border-white/10 bg-black/25 p-2 text-left text-xs transition hover:border-indigo-400/40"
                          >
                            <span className="shrink-0 rounded bg-indigo-500/25 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-200">
                              {formatTimeMs(m.timestampMs)}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="font-semibold text-white">{m.label}: </span>
                              <span className="text-slate-300">{m.detail}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>

        {/* Footer with Summarize Button */}
        <div className="flex items-center justify-between gap-3 border-t border-white/10 bg-[#121726] p-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
          >
            Close
          </button>

          <button
            type="button"
            disabled={summarizing || loading}
            onClick={() => handleSummarize(Boolean(summary))}
            className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:brightness-110 disabled:opacity-60 sm:text-sm"
          >
            {summarizing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Synthesizing Thesis &amp; Q&amp;A...
              </>
            ) : summary ? (
              <>
                <RefreshCw className="h-4 w-4" />
                Re-summarize
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Summarize
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

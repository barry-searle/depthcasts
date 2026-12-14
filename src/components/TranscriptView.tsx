"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  LocateFixed,
  AlertTriangle,
  MessageSquareQuote,
  RefreshCw,
  Loader2,
  Sparkles,
  Bookmark,
  X,
} from "lucide-react";
import { EpisodeRecord, TranscriptSegment } from "@/lib/types";
import type { EpisodeBookmark } from "@/lib/bookmark-store";
import { formatTimeMs } from "@/lib/time";
import { loadTranscriptAutoScroll, saveTranscriptAutoScroll } from "@/lib/transcript-prefs";
import type { SentimentMatch } from "@/app/api/sentiment/route";
import type { InsightHighlight } from "@/app/api/highlights/route";

interface TranscriptViewProps {
  episode: EpisodeRecord;
  currentTimeMs: number;
  seekTrigger?: number;
  viewMode?: "transcript" | "highlights";
  autoFollow?: boolean;
  onToggleAutoFollow?: () => void;
  hideTopControls?: boolean;
  bookmarks?: EpisodeBookmark[];
  onAddBookmark?: (timestampMs: number, segmentText?: string) => void;
  onDeleteBookmark?: (bookmarkId: string) => void;
  sentimentData?: { subject: string; summary: string | null; matches: SentimentMatch[] };
  insightHighlights?: InsightHighlight[];
  loadingHighlights?: boolean;
  onToggleViewMode?: (mode: "transcript" | "highlights") => void;
  onSeekToMs: (ms: number) => void;
  onPauseAndArgueAtMs: (ms: number) => void;
  onEpisodeUpdated?: (episode: EpisodeRecord) => void;
}

export function TranscriptView({
  episode,
  currentTimeMs,
  seekTrigger = 0,
  viewMode = "transcript",
  autoFollow: controlledAutoFollow,
  onToggleAutoFollow,
  hideTopControls = false,
  bookmarks = [],
  onAddBookmark,
  onDeleteBookmark,
  sentimentData,
  insightHighlights = [],
  loadingHighlights = false,
  onToggleViewMode,
  onSeekToMs,
  onPauseAndArgueAtMs,
  onEpisodeUpdated,
}: TranscriptViewProps) {
  const [internalAutoFollow, setInternalAutoFollow] = useState(false);

  useEffect(() => {
    if (typeof controlledAutoFollow === "boolean") return;
    setInternalAutoFollow(loadTranscriptAutoScroll());
  }, [controlledAutoFollow]);

  const autoFollow =
    typeof controlledAutoFollow === "boolean" ? controlledAutoFollow : internalAutoFollow;

  const handleToggleAutoFollow = () => {
    if (onToggleAutoFollow) {
      onToggleAutoFollow();
      return;
    }
    setInternalAutoFollow((prev) => {
      const next = !prev;
      saveTranscriptAutoScroll(next);
      return next;
    });
  };
  const [pollingHappyScribe, setPollingHappyScribe] = useState(false);
  const [pollStatusText, setPollStatusText] = useState<string | null>(null);
  const [transcribingWhisper, setTranscribingWhisper] = useState(false);
  const [whisperStatus, setWhisperStatus] = useState<string | null>(null);
  const [whisperProgressPct, setWhisperProgressPct] = useState<number>(0);
  const [liveSegments, setLiveSegments] = useState<TranscriptSegment[]>([]);
  const [whisperError, setWhisperError] = useState<string | null>(null);
  const [expandedUnpackBookmarkId, setExpandedUnpackBookmarkId] = useState<string | null>(null);
  const activeRef = useRef<HTMLDivElement | null>(null);

  const displayedSegments =
    episode.segments.length > 0 ? episode.segments : liveSegments;

  // Match exact segment OR closest preceding segment if currentTimeMs falls in a brief silence gap
  let activeIndex = displayedSegments.findIndex(
    (seg) => currentTimeMs >= seg.startMs && currentTimeMs < seg.endMs
  );
  if (activeIndex === -1 && displayedSegments.length > 0) {
    for (let i = displayedSegments.length - 1; i >= 0; i--) {
      if (displayedSegments[i].startMs <= currentTimeMs) {
        activeIndex = i;
        break;
      }
    }
    if (activeIndex === -1) activeIndex = 0;
  }

  useEffect(() => {
    if (autoFollow && activeRef.current) {
      activeRef.current.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [activeIndex, autoFollow]);

  // Only snap to the highlighted segment on seek when Auto-scroll is explicitly turned on
  useEffect(() => {
    if (autoFollow && seekTrigger > 0 && activeRef.current) {
      activeRef.current.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [seekTrigger, activeIndex, autoFollow]);

  async function handlePollHappyScribe() {
    setPollingHappyScribe(true);
    setPollStatusText(null);
    try {
      const res = await fetch(
        `/api/episodes/happyscribe?episodeId=${encodeURIComponent(episode.id)}`
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to check Happy Scribe status.");
      }
      if (data.ready && data.episode && onEpisodeUpdated) {
        onEpisodeUpdated(data.episode as EpisodeRecord);
      } else {
        setPollStatusText(`Happy Scribe status: ${data.state || "processing"} — try again in a moment.`);
      }
    } catch (err) {
      setPollStatusText(err instanceof Error ? err.message : "Could not check Happy Scribe status.");
    } finally {
      setPollingHappyScribe(false);
    }
  }

  if (episode.transcriptStatus === "happyscribe_pending") {
    return (
      <div className="rounded-2xl border border-indigo-400/30 bg-indigo-500/10 p-5 text-sm text-indigo-100">
        <div className="flex items-start gap-3">
          <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 text-indigo-300" />
          <div className="flex-1">
            <h3 className="font-semibold text-indigo-200">
              Transcribing via Happy Scribe
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-indigo-100/85">
              No{" "}
              <code className="rounded bg-white/10 px-1 py-0.5 text-[11px]">
                &lt;podcast:transcript&gt;
              </code>{" "}
              was present in the RSS feed, so Depthcasts submitted this episode to Happy Scribe
              (job <code className="font-mono">{episode.happyScribeTranscriptionId}</code>) before
              falling back to Whisper.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={pollingHappyScribe}
                onClick={handlePollHappyScribe}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-50"
              >
                {pollingHappyScribe ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Check Happy Scribe Status
              </button>
              {pollStatusText && (
                <span className="text-xs text-indigo-200">{pollStatusText}</span>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  async function handleTranscribeWithWhisper() {
    setTranscribingWhisper(true);
    setWhisperError(null);
    setWhisperStatus("Connecting to private Cloud Run Whisper...");
    setWhisperProgressPct(0);
    setLiveSegments([]);

    try {
      const res = await fetch("/api/episodes/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ episodeId: episode.id }),
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Whisper transcription failed.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let totalDurationSec = episode.durationSec || 0;
      let count = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const rawEvent of events) {
          const line = rawEvent.trim();
          if (!line.startsWith("data:")) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;

          try {
            const evt = JSON.parse(jsonStr) as {
              event?: string;
              message?: string;
              segment?: TranscriptSegment;
              durationSec?: number;
              episode?: EpisodeRecord;
              error?: string;
            };

            if (evt.event === "status" && evt.message) {
              setWhisperStatus(evt.message);
            } else if (evt.event === "meta" && evt.durationSec) {
              totalDurationSec = evt.durationSec;
              setWhisperStatus(
                `Transcribing ${formatTimeMs(totalDurationSec * 1000)} audio on Cloud Run...`
              );
            } else if (evt.event === "segment" && evt.segment) {
              count += 1;
              if (evt.durationSec) totalDurationSec = evt.durationSec;
              const seg = evt.segment;
              setLiveSegments((prev) => [...prev, seg]);
              if (totalDurationSec > 0) {
                const pct = Math.min(
                  99,
                  Math.round((seg.endMs / 1000 / totalDurationSec) * 100)
                );
                setWhisperProgressPct(pct);
                setWhisperStatus(
                  `Transcribing ${formatTimeMs(seg.endMs)} / ${formatTimeMs(
                    totalDurationSec * 1000
                  )} (${count} segments)`
                );
              } else {
                setWhisperStatus(`Transcribed ${count} segments...`);
              }
            } else if (evt.event === "done" && evt.episode) {
              setWhisperProgressPct(100);
              setWhisperStatus(null);
              if (onEpisodeUpdated) {
                onEpisodeUpdated(evt.episode);
              }
            } else if (evt.event === "error") {
              throw new Error(evt.error || "Whisper transcription failed.");
            }
          } catch (parseErr) {
            if (parseErr instanceof Error && parseErr.message !== "Unexpected end of JSON input") {
              throw parseErr;
            }
          }
        }
      }
    } catch (err) {
      setWhisperError(
        err instanceof Error ? err.message : "Could not transcribe episode with Whisper."
      );
    } finally {
      setTranscribingWhisper(false);
    }
  }

  if (
    (episode.transcriptStatus === "whisper_required" || episode.segments.length === 0) &&
    displayedSegments.length === 0
  ) {
    return (
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-100">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div className="flex-1">
            <h3 className="font-semibold text-amber-200">
              No RSS Transcript — Ready for Self-Hosted Whisper
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-amber-100/85">
              {episode.whisperFallbackMessage ||
                "No <podcast:transcript> tag was found in the RSS feed. Audio playback works immediately, or you can run your private Cloud Run Whisper service to generate synced timestamps."}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={transcribingWhisper}
                onClick={handleTranscribeWithWhisper}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
              >
                {transcribingWhisper ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Transcribing...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    Transcribe with Whisper
                  </>
                )}
              </button>
              {whisperStatus && (
                <span className="text-xs text-amber-200">{whisperStatus}</span>
              )}
            </div>
            {whisperError && (
              <p className="mt-2 text-xs text-rose-300">{whisperError}</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  const sentimentByIndex = new Map<number, SentimentMatch>();
  for (const m of sentimentData?.matches || []) {
    sentimentByIndex.set(m.index, m);
  }
  const insightByIndex = new Map<number, InsightHighlight>();
  for (const h of insightHighlights) {
    insightByIndex.set(h.index, h);
  }

  // Classify each segment's highlight color: green (positive), red (negative), blue (insightful)
  const classified = displayedSegments.map((seg, idx) => {
    const sent = sentimentByIndex.get(idx);
    const insight = insightByIndex.get(idx);
    let color: "green" | "red" | "blue" | "none" = "none";
    let badge: string | undefined;

    if (sent?.sentiment === "positive") {
      color = "green";
      badge = sent.reason
        ? `Positive (${sentimentData?.subject}): ${sent.reason}`
        : `Positive (${sentimentData?.subject})`;
    } else if (sent?.sentiment === "negative") {
      color = "red";
      badge = sent.reason
        ? `Negative (${sentimentData?.subject}): ${sent.reason}`
        : `Negative (${sentimentData?.subject})`;
    } else if (insight) {
      color = "blue";
      badge = `Insight: ${insight.reason}`;
    }

    return { seg, idx, color, badge };
  });

  const blueCount = classified.filter((c) => c.color === "blue").length;
  const allColoredWithNoBlue =
    classified.length > 0 &&
    classified.every((c) => c.color === "green" || c.color === "red") &&
    blueCount === 0;

  const visibleItems =
    viewMode === "highlights"
      ? allColoredWithNoBlue
        ? classified
        : classified.filter((c) => c.color !== "none")
      : classified;

  // Map every bookmark to its owning segment index so Bookmark / Unpack pills appear right on the segment
  const bookmarksBySegIndex = new Map<number, EpisodeBookmark[]>();
  if (bookmarks.length > 0 && displayedSegments.length > 0) {
    for (const bm of bookmarks) {
      let targetIdx = displayedSegments.findIndex(
        (s) => bm.timestampMs >= s.startMs && bm.timestampMs < s.endMs
      );
      if (targetIdx === -1) {
        for (let i = displayedSegments.length - 1; i >= 0; i--) {
          if (displayedSegments[i].startMs <= bm.timestampMs) {
            targetIdx = i;
            break;
          }
        }
        if (targetIdx === -1) targetIdx = 0;
      }
      const list = bookmarksBySegIndex.get(targetIdx) || [];
      list.push(bm);
      bookmarksBySegIndex.set(targetIdx, list);
    }
  }

  return (
    <div className="flex flex-col">
      {transcribingWhisper && (
        <div className="mb-3 rounded-2xl border border-indigo-400/35 bg-indigo-500/10 p-3.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 font-medium text-indigo-200">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {whisperStatus || "Transcribing..."}
            </span>
            <span className="font-mono text-indigo-300">{whisperProgressPct}%</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-indigo-400 transition-all duration-300"
              style={{ width: `${Math.max(4, whisperProgressPct)}%` }}
            />
          </div>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
            {viewMode === "highlights" ? "Episode Highlights" : "Synced Transcript"}
          </h2>
          <p className="text-[11px] text-slate-500">
            {viewMode === "highlights"
              ? "Green/Red from Sentiment Analysis · Blue for insightful moments"
              : "Tap any segment to jump straight there"}
          </p>
        </div>

        {!hideTopControls && (
          <div className="flex flex-wrap items-center gap-2">
            {onToggleViewMode && (
              <button
                type="button"
                onClick={() =>
                  onToggleViewMode(viewMode === "highlights" ? "transcript" : "highlights")
                }
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  viewMode === "highlights"
                    ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                    : "border-white/15 bg-white/5 text-slate-200 hover:border-sky-400/50 hover:text-white"
                }`}
              >
                {loadingHighlights ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-sky-300" />
                )}
                {viewMode === "highlights" ? "Show Full Transcript" : "Show Highlights"}
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleAutoFollow}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                autoFollow
                  ? "border-indigo-400/50 bg-indigo-500/15 text-indigo-200"
                  : "border-white/10 bg-white/5 text-slate-400 hover:text-white"
              }`}
            >
              <LocateFixed className="h-3.5 w-3.5" />
              {autoFollow ? "Auto-scroll On" : "Auto-scroll Off"}
            </button>
          </div>
        )}
      </div>

      {viewMode === "highlights" && loadingHighlights && visibleItems.length === 0 ? (
        <div className="flex items-center gap-2 rounded-2xl border border-sky-400/30 bg-sky-500/10 p-5 text-xs text-sky-200">
          <Loader2 className="h-4 w-4 animate-spin" />
          Finding insightful moments in the transcript...
        </div>
      ) : viewMode === "highlights" && visibleItems.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-xs text-slate-400">
          No highlights found yet for this episode.
        </div>
      ) : (
        <div className="space-y-2.5 pb-40">
          {visibleItems.map(({ seg, idx, color, badge }) => {
            const isActive = idx === activeIndex;
            const segBookmarks = bookmarksBySegIndex.get(idx) || [];
            const hasManualBookmark = segBookmarks.some((b) => b.attribute !== "Unpack");
            const highlightStyle =
              viewMode === "highlights"
                ? color === "green"
                  ? "border-emerald-400/55 bg-emerald-500/15"
                  : color === "red"
                    ? "border-rose-400/55 bg-rose-500/15"
                    : color === "blue"
                      ? "border-sky-400/55 bg-sky-500/15"
                      : "border-white/[0.07] bg-white/[0.025]"
                : isActive
                  ? "border-indigo-400/70 bg-indigo-500/15 shadow-md shadow-indigo-950/50"
                  : "border-white/[0.07] bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.05]";

            return (
              <div
                key={`${seg.startMs}-${idx}`}
                ref={isActive ? activeRef : null}
                onClick={() => onSeekToMs(seg.startMs)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSeekToMs(seg.startMs);
                  }
                }}
                className={`group relative cursor-pointer rounded-2xl border p-3.5 transition-all sm:p-4 ${highlightStyle} ${
                  viewMode === "highlights" && isActive ? "ring-2 ring-white/50" : ""
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-medium ${
                        isActive
                          ? "bg-indigo-500 text-white"
                          : "bg-white/10 text-slate-300"
                      }`}
                    >
                      {formatTimeMs(seg.startMs)}
                    </span>
                    {seg.speaker && (
                      <span
                        className={`text-xs font-semibold ${
                          isActive ? "text-indigo-200" : "text-slate-300"
                        }`}
                      >
                        {seg.speaker}
                      </span>
                    )}
                    {viewMode === "highlights" && badge && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          color === "green"
                            ? "bg-emerald-500/25 text-emerald-200"
                            : color === "red"
                              ? "bg-rose-500/25 text-rose-200"
                              : "bg-sky-500/25 text-sky-200"
                        }`}
                      >
                        {badge}
                      </span>
                    )}

                    {/* Bookmark & Unpack Pills directly on the segment */}
                    {segBookmarks.map((bm) =>
                      bm.attribute === "Unpack" ? (
                        <button
                          key={bm.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedUnpackBookmarkId((curr) =>
                              curr === bm.id ? null : bm.id
                            );
                          }}
                          title="View Unpack Q&A"
                          className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-200 transition hover:bg-amber-400/25"
                        >
                          <Sparkles className="h-2.5 w-2.5" />
                          Unpack
                        </button>
                      ) : (
                        <span
                          key={bm.id}
                          className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200"
                        >
                          <Bookmark className="h-2.5 w-2.5 fill-current" />
                          Bookmarked
                          {onDeleteBookmark && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteBookmark(bm.id);
                              }}
                              aria-label="Remove bookmark"
                              className="ml-0.5 rounded-full p-0.5 hover:bg-emerald-400/25"
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          )}
                        </span>
                      )
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {onAddBookmark && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAddBookmark(seg.startMs, seg.text);
                        }}
                        title="Bookmark this moment"
                        aria-label={`Bookmark segment at ${formatTimeMs(seg.startMs)}`}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                          hasManualBookmark
                            ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                            : "border-white/15 bg-white/5 text-slate-300 opacity-85 hover:border-emerald-400/50 hover:bg-emerald-500/15 hover:text-emerald-200 group-hover:opacity-100"
                        }`}
                      >
                        <Bookmark
                          className={`h-3 w-3 ${hasManualBookmark ? "fill-current" : ""}`}
                        />
                        <span className="hidden sm:inline">Bookmark</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPauseAndArgueAtMs(seg.startMs + 2000);
                      }}
                      title="Unpack this moment"
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2 py-1 text-[11px] font-medium text-amber-200 opacity-85 transition hover:bg-amber-400/20 hover:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                    >
                      <MessageSquareQuote className="h-3 w-3" />
                      Unpack
                    </button>
                  </div>
                </div>

                <p
                  className={`text-sm leading-relaxed sm:text-[15px] ${
                    isActive ? "font-medium text-white" : "text-slate-200"
                  }`}
                >
                  {seg.text}
                </p>

                {/* Inline expandable Unpack Q&A card when user clicks an Unpack pill */}
                {segBookmarks.some((b) => b.id === expandedUnpackBookmarkId) && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-3 space-y-2 rounded-xl border border-amber-400/30 bg-black/45 p-3 text-xs"
                  >
                    {segBookmarks
                      .filter((b) => b.id === expandedUnpackBookmarkId)
                      .map((bm) => (
                        <div key={bm.id} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold tracking-wider text-amber-300 uppercase">
                              Unpack Q&amp;A · {formatTimeMs(bm.timestampMs)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setExpandedUnpackBookmarkId(null)}
                              aria-label="Close Q&A"
                              className="text-slate-400 hover:text-white"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <p className="font-semibold text-white">Q: {bm.question}</p>
                          <p className="whitespace-pre-wrap leading-relaxed text-slate-200">
                            {bm.response}
                          </p>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

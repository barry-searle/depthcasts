"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  Loader2,
  AlertCircle,
  ThumbsUp,
  ThumbsDown,
  Play,
  Sparkles,
} from "lucide-react";
import { EpisodeRecord } from "@/lib/types";
import { formatTimeMs } from "@/lib/time";
import type { SentimentMatch } from "@/app/api/sentiment/route";

interface SentimentViewProps {
  episodes: EpisodeRecord[];
  activeEpisode: EpisodeRecord;
  savedSentiment?: Record<string, { subject: string; summary: string | null; matches: SentimentMatch[] }>;
  onSentimentComputed?: (
    episodeId: string,
    data: { subject: string; summary: string | null; matches: SentimentMatch[] }
  ) => void;
  onSelectEpisodeAndSeek: (episode: EpisodeRecord, seekToMs: number) => void;
}

type SentimentFilter = "all" | "relevant" | "positive" | "negative";

export function SentimentView({
  episodes,
  activeEpisode,
  savedSentiment,
  onSentimentComputed,
  onSelectEpisodeAndSeek,
}: SentimentViewProps) {
  const transcribedEpisodes = useMemo(
    () => episodes.filter((e) => e.segments.length > 0),
    [episodes]
  );

  const initialId =
    activeEpisode.segments.length > 0
      ? activeEpisode.id
      : transcribedEpisodes[0]?.id || activeEpisode.id;
  const initialSaved = savedSentiment?.[initialId];

  const [selectedId, setSelectedId] = useState<string>(initialId);
  const [subject, setSubject] = useState(initialSaved?.subject || "");
  const [analyzedSubject, setAnalyzedSubject] = useState(initialSaved?.subject || "");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(initialSaved?.summary || null);
  const [matchesMap, setMatchesMap] = useState<Map<number, SentimentMatch>>(() => {
    const m = new Map<number, SentimentMatch>();
    for (const item of initialSaved?.matches || []) {
      m.set(item.index, item);
    }
    return m;
  });
  const [filter, setFilter] = useState<SentimentFilter>("all");

  const selectedEpisode =
    episodes.find((e) => e.id === selectedId) || activeEpisode;

  const suggestedTerms = useMemo(() => {
    const lower = `${selectedEpisode.title} ${selectedEpisode.podcastTitle}`.toLowerCase();
    if (lower.includes("animal") || lower.includes("ezra")) {
      return ["industrial farming", "cage-free practices", "animal cruelty"];
    }
    if (lower.includes("moat") || lower.includes("model")) {
      return ["open-weights models", "proprietary weights", "inference economics"];
    }
    if (lower.includes("housing")) {
      return ["luxury apartments", "rent control", "Vienna social housing"];
    }
    if (lower.includes("sleep")) {
      return ["8-hour sleep rule", "sleep wearables", "afternoon caffeine"];
    }
    return ["Joe Biden", "AI", "climate"];
  }, [selectedEpisode.title, selectedEpisode.podcastTitle]);

  async function runAnalysis(term: string) {
    const trimmed = term.trim();
    if (!trimmed) return;
    setSubject(trimmed);
    setIsAnalyzing(true);
    setError(null);
    setSummary(null);

    try {
      const res = await fetch("/api/sentiment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          episodeId: selectedEpisode.id,
          subject: trimmed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Sentiment analysis failed.");
      }

      const nextMap = new Map<number, SentimentMatch>();
      const matchList = (data.matches || []) as SentimentMatch[];
      for (const m of matchList) {
        nextMap.set(m.index, m);
      }
      setMatchesMap(nextMap);
      setSummary(data.summary || null);
      setAnalyzedSubject(trimmed);
      setFilter("all");
      if (onSentimentComputed) {
        onSentimentComputed(selectedEpisode.id, {
          subject: trimmed,
          summary: data.summary || null,
          matches: matchList,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sentiment analysis failed.");
    } finally {
      setIsAnalyzing(false);
    }
  }

  let positiveCount = 0;
  let negativeCount = 0;
  matchesMap.forEach((m) => {
    if (m.sentiment === "positive") positiveCount++;
    else if (m.sentiment === "negative") negativeCount++;
  });
  const unrelatedCount = Math.max(
    0,
    selectedEpisode.segments.length - positiveCount - negativeCount
  );

  return (
    <div className="space-y-5 pb-40">
      {/* Controls Card */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-indigo-300">
          <Activity className="h-4 w-4" />
          <span>Subject Sentiment Analysis</span>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Enter any person, policy, or topic. Segments expressing{" "}
          <span className="font-semibold text-emerald-300">positive</span> sentiment are highlighted
          in green, <span className="font-semibold text-rose-300">negative</span> in red, and
          unrelated parts remain clean uncolored text.
        </p>

        {/* Episode Selector */}
        <div className="mt-3">
          <label className="mb-1 block text-[11px] font-medium text-slate-400">
            Transcribed Episode
          </label>
          <select
            value={selectedEpisode.id}
            onChange={(e) => {
              const nextId = e.target.value;
              setSelectedId(nextId);
              const cached = savedSentiment?.[nextId];
              const nextMap = new Map<number, SentimentMatch>();
              for (const item of cached?.matches || []) {
                nextMap.set(item.index, item);
              }
              setMatchesMap(nextMap);
              setSummary(cached?.summary || null);
              setSubject(cached?.subject || "");
              setAnalyzedSubject(cached?.subject || "");
              setError(null);
            }}
            className="w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
          >
            {episodes.map((ep) => (
              <option key={ep.id} value={ep.id} className="bg-[#0d1017]">
                {ep.podcastTitle}: {ep.title}
                {ep.segments.length === 0 ? " (not transcribed yet)" : ` (${ep.segments.length} segs)`}
              </option>
            ))}
          </select>
        </div>

        {/* Subject Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAnalysis(subject);
          }}
          className="mt-3 flex flex-col gap-2 sm:flex-row"
        >
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder='Enter a subject or name (e.g. "Joe Biden", "industrial farming", "cage-free")'
            className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isAnalyzing || !subject.trim() || selectedEpisode.segments.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Analyzing...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Analyze Sentiment
              </>
            )}
          </button>
        </form>

        {/* Quick suggestions */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-500">Try:</span>
          {suggestedTerms.map((term) => (
            <button
              key={term}
              type="button"
              disabled={isAnalyzing || selectedEpisode.segments.length === 0}
              onClick={() => runAnalysis(term)}
              className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-indigo-400/50 hover:bg-indigo-500/15 hover:text-white disabled:opacity-40"
            >
              {term}
            </button>
          ))}
        </div>

        {selectedEpisode.segments.length === 0 && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>
              This episode does not have a transcript yet. Transcribe it from the Player or queue it
              in <strong>Next Up</strong> to analyze sentiment as soon as it finishes.
            </span>
          </div>
        )}

        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Sentiment Summary & Filters */}
      {analyzedSubject && (
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              Sentiment toward &ldquo;{analyzedSubject}&rdquo;
            </h3>
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-medium text-emerald-300">
                <ThumbsUp className="h-3 w-3" />
                {positiveCount} Positive
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 font-medium text-rose-300">
                <ThumbsDown className="h-3 w-3" />
                {negativeCount} Negative
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-slate-300">
                {unrelatedCount} Unrelated
              </span>
            </div>
          </div>

          {summary && (
            <p className="mt-2 text-xs leading-relaxed text-slate-300">{summary}</p>
          )}

          <div className="mt-3 flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: "Full Transcript" },
                { id: "relevant", label: `Relevant Only (${positiveCount + negativeCount})` },
                { id: "positive", label: `Positive (${positiveCount})` },
                { id: "negative", label: `Negative (${negativeCount})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  filter === f.id
                    ? "bg-indigo-500 text-white"
                    : "border border-white/10 bg-white/5 text-slate-300 hover:text-white"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Color-Coded Transcript */}
      {selectedEpisode.segments.length > 0 && (
        <section className="space-y-2">
          {selectedEpisode.segments.map((seg, idx) => {
            const match = matchesMap.get(idx);
            const sentiment = match?.sentiment || "unrelated";

            if (filter === "relevant" && sentiment === "unrelated") return null;
            if (filter === "positive" && sentiment !== "positive") return null;
            if (filter === "negative" && sentiment !== "negative") return null;

            const isPositive = sentiment === "positive";
            const isNegative = sentiment === "negative";

            return (
              <div
                key={`${seg.startMs}-${idx}`}
                onClick={() => onSelectEpisodeAndSeek(selectedEpisode, seg.startMs)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectEpisodeAndSeek(selectedEpisode, seg.startMs);
                  }
                }}
                className={`group cursor-pointer rounded-xl px-3.5 py-2.5 transition ${
                  isPositive
                    ? "border border-emerald-400/45 bg-emerald-500/15 text-emerald-50 hover:bg-emerald-500/20"
                    : isNegative
                      ? "border border-rose-400/45 bg-rose-500/15 text-rose-50 hover:bg-rose-500/20"
                      : "text-slate-300 hover:bg-white/[0.04]"
                }`}
              >
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${
                        isPositive
                          ? "bg-emerald-500/30 text-emerald-200"
                          : isNegative
                            ? "bg-rose-500/30 text-rose-200"
                            : "bg-white/10 text-slate-400"
                      }`}
                    >
                      {formatTimeMs(seg.startMs)}
                    </span>
                    {seg.speaker && (
                      <span className="text-xs font-semibold text-white">
                        {seg.speaker}
                      </span>
                    )}
                    {match?.reason && (
                      <span
                        className={`text-[11px] font-medium ${
                          isPositive ? "text-emerald-300" : "text-rose-300"
                        }`}
                      >
                        · {match.reason}
                      </span>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 opacity-0 transition group-hover:opacity-100">
                    <Play className="h-3 w-3 fill-current" />
                    Jump
                  </span>
                </div>
                <p className="text-sm leading-relaxed">{seg.text}</p>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import { Calendar, Check, Clock, Copy, FileText, Loader2, X } from "lucide-react";
import { formatDurationSec } from "@/lib/time";

export interface ShowNotesPopupData {
  title: string;
  podcastTitle?: string;
  artworkUrl?: string;
  pubDate?: string;
  durationSec?: number;
  description?: string;
  /** Optional subtitle label, e.g. "Episode Show Notes" or "About Show" */
  badgeLabel?: string;
}

interface ShowNotesModalProps {
  data: ShowNotesPopupData | null;
  loading?: boolean;
  onClose: () => void;
  /** Optional audio seek callback so timestamps like 12:34 or 1:05:22 inside show notes are clickable */
  onSeekToMs?: (ms: number) => void;
}

function formatPubDate(raw?: string): string | null {
  if (!raw) return null;
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) return raw;
  return new Date(ts).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function parseTimestampTokenToMs(token: string): number | null {
  const parts = token.split(":").map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    const [mins, secs] = parts;
    if (secs >= 60) return null;
    return (mins * 60 + secs) * 1000;
  }
  if (parts.length === 3) {
    const [hours, mins, secs] = parts;
    if (mins >= 60 || secs >= 60) return null;
    return (hours * 3600 + mins * 60 + secs) * 1000;
  }
  return null;
}

/**
 * Renders full, untruncated show notes with preserved paragraphs, clickable URLs,
 * and optional clickable chapter timestamps (e.g. 05:30 or 1:12:45).
 */
export function FormattedShowNotes({
  text,
  onSeekToMs,
  className = "space-y-3 text-sm text-slate-200",
}: {
  text: string;
  onSeekToMs?: (ms: number) => void;
  className?: string;
}) {
  const paragraphs = text.split(/\n+/);

  return (
    <div className={className}>
      {paragraphs.map((para, idx) => {
        // Split URLs first so timestamps inside URLs aren't matched
        const urlSegments = para.split(/(https?:\/\/[^\s<>()]+)/g);
        return (
          <p key={idx} className="whitespace-pre-wrap break-words leading-relaxed">
            {urlSegments.map((segment, sIdx) => {
              if (/^https?:\/\//.test(segment)) {
                // Trim trailing punctuation like ".", ",", ")", "]" from bare URLs
                const match = segment.match(/^(https?:\/\/[^\s<>()]*?)([.,;:!?)\]]*)$/);
                const cleanUrl = match ? match[1] : segment;
                const trailing = match ? match[2] : "";
                return (
                  <React.Fragment key={sIdx}>
                    <a
                      href={cleanUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-all text-indigo-300 underline decoration-indigo-400/50 underline-offset-2 hover:text-indigo-200"
                    >
                      {cleanUrl}
                    </a>
                    {trailing}
                  </React.Fragment>
                );
              }

              if (!onSeekToMs) {
                return <React.Fragment key={sIdx}>{segment}</React.Fragment>;
              }

              const tsParts = segment.split(/\b((?:\d{1,2}:)?\d{1,2}:\d{2})\b/g);
              return (
                <React.Fragment key={sIdx}>
                  {tsParts.map((part, tIdx) => {
                    if (/^(?:\d{1,2}:)?\d{1,2}:\d{2}$/.test(part)) {
                      const ms = parseTimestampTokenToMs(part);
                      if (ms !== null) {
                        return (
                          <button
                            key={tIdx}
                            type="button"
                            onClick={() => onSeekToMs(ms)}
                            title={`Jump to ${part}`}
                            className="mx-0.5 inline-flex items-center rounded bg-indigo-500/20 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-200 transition hover:bg-indigo-500/35 hover:text-white"
                          >
                            {part}
                          </button>
                        );
                      }
                    }
                    return <React.Fragment key={tIdx}>{part}</React.Fragment>;
                  })}
                </React.Fragment>
              );
            })}
          </p>
        );
      })}
    </div>
  );
}

export function ShowNotesModal({
  data,
  loading = false,
  onClose,
  onSeekToMs,
}: ShowNotesModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!data) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [data, onClose]);

  useEffect(() => {
    setCopied(false);
  }, [data?.title, data?.description]);

  if (!data) return null;

  const pubLabel = formatPubDate(data.pubDate);

  const handleCopy = async () => {
    if (!data.description) return;
    try {
      await navigator.clipboard.writeText(data.description);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Show notes for ${data.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-slate-950 shadow-2xl shadow-black/80">
        {/* Header */}
        <header className="flex items-start justify-between gap-3 border-b border-white/10 bg-gradient-to-r from-indigo-500/15 via-slate-900 to-slate-950 px-5 py-4">
          <div className="flex min-w-0 items-start gap-3.5">
            {data.artworkUrl && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={data.artworkUrl}
                alt={data.podcastTitle || data.title}
                className="h-14 w-14 shrink-0 rounded-2xl object-cover shadow-md ring-1 ring-white/15"
              />
            )}
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-indigo-300 uppercase">
                <FileText className="h-3.5 w-3.5" />
                {data.badgeLabel || "Complete Show Notes"}
              </span>
              {data.podcastTitle && (
                <p className="mt-0.5 truncate text-xs font-medium text-slate-400">
                  {data.podcastTitle}
                </p>
              )}
              <h2 className="mt-0.5 text-base font-bold text-white sm:text-lg">{data.title}</h2>
              {(pubLabel || data.durationSec) && (
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                  {pubLabel && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3 text-slate-500" />
                      {pubLabel}
                    </span>
                  )}
                  {data.durationSec ? (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3 text-slate-500" />
                      {formatDurationSec(data.durationSec)}
                    </span>
                  ) : null}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close show notes"
            className="shrink-0 rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Scrollable Full Show Notes Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
          {loading && (
            <div className="mb-3 flex items-center gap-2 rounded-xl border border-indigo-400/25 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-200">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Loading complete show notes from RSS feed…
            </div>
          )}

          {data.description ? (
            <FormattedShowNotes
              text={data.description}
              onSeekToMs={
                onSeekToMs
                  ? (ms) => {
                      onSeekToMs(ms);
                      onClose();
                    }
                  : undefined
              }
            />
          ) : !loading ? (
            <p className="text-sm text-slate-400">
              No show notes were provided in this episode&apos;s RSS feed.
            </p>
          ) : null}
        </div>

        {/* Footer */}
        <footer className="flex items-center justify-between gap-2 border-t border-white/10 bg-slate-900/70 px-5 py-3">
          <button
            type="button"
            disabled={!data.description}
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10 disabled:opacity-40"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Notes
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-indigo-500 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-400"
          >
            Close
          </button>
        </footer>
      </div>
    </div>
  );
}

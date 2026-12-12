"use client";

import React from "react";
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Sparkles,
  Gauge,
  CheckCheck,
  Cast,
} from "lucide-react";
import { EpisodeRecord } from "@/lib/types";
import { formatTimeMs } from "@/lib/time";

interface AudioPlayerBarProps {
  episode: EpisodeRecord;
  isPlaying: boolean;
  currentTimeMs: number;
  durationMs: number;
  playbackRate: number;
  onTogglePlay: () => void;
  onSkipSeconds: (deltaSec: number) => void;
  onSeekToMs: (ms: number) => void;
  onCycleSpeed: () => void;
  onMarkAsPlayed: () => void;
  isPlayed?: boolean;
  onPauseAndArgue: () => void;
  variant?: "docked" | "inline";
  visible?: boolean;
  isCasting?: boolean;
  castDeviceName?: string | null;
  onCastClick?: () => void;
}

export function AudioPlayerBar({
  episode,
  isPlaying,
  currentTimeMs,
  durationMs,
  playbackRate,
  onTogglePlay,
  onSkipSeconds,
  onSeekToMs,
  onCycleSpeed,
  onMarkAsPlayed,
  isPlayed = false,
  onPauseAndArgue,
  variant = "docked",
  visible = true,
  isCasting = false,
  castDeviceName = null,
  onCastClick,
}: AudioPlayerBarProps) {
  const safeDuration = Math.max(durationMs, 1000);
  const progressPct = Math.min(100, Math.max(0, (currentTimeMs / safeDuration) * 100));

  const controlsContent = (
    <>
      {/* Progress Scrubber */}
      <div className="mb-3 flex items-center gap-2.5">
        <span className="w-10 text-left font-mono text-[11px] text-slate-400">
          {formatTimeMs(currentTimeMs)}
        </span>
        <div className="relative flex flex-1 items-center">
          <input
            type="range"
            aria-label="Seek audio position"
            min={0}
            max={safeDuration}
            step={500}
            value={Math.min(currentTimeMs, safeDuration)}
            onChange={(e) => onSeekToMs(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-indigo-400"
            style={{
              background: `linear-gradient(to right, #818cf8 ${progressPct}%, rgba(255,255,255,0.15) ${progressPct}%)`,
            }}
          />
        </div>
        <span className="w-10 text-right font-mono text-[11px] text-slate-400">
          {formatTimeMs(safeDuration)}
        </span>
      </div>

      {/* Main Controls Row */}
      <div
        className={`flex items-center gap-2 ${
          variant === "inline" ? "justify-center" : "justify-between"
        }`}
      >
        {/* Episode mini title (docked bar on desktop/tablet) */}
        {variant === "docked" && (
          <div className="hidden min-w-0 flex-1 sm:block">
            <p className="truncate text-xs font-semibold text-white">{episode.title}</p>
            <p className="truncate text-[11px] text-slate-400">
              {isCasting && castDeviceName
                ? `Casting to ${castDeviceName}`
                : episode.podcastTitle}
            </p>
          </div>
        )}

        {/* Transport Controls */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={onCycleSpeed}
            aria-label={`Playback speed ${playbackRate}x`}
            className="inline-flex h-9 min-w-[2.5rem] items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/5 px-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10 sm:h-10 sm:min-w-[3.25rem] sm:px-2"
          >
            <Gauge className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
            {playbackRate}x
          </button>

          <button
            type="button"
            onClick={() => onSkipSeconds(-15)}
            aria-label="Rewind 15 seconds"
            className="relative flex h-9 w-9 items-center justify-center rounded-xl text-slate-200 transition hover:bg-white/10 active:scale-95 sm:h-10 sm:w-10"
          >
            <RotateCcw className="h-5 w-5" />
            <span className="absolute text-[9px] font-bold">15</span>
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? "Pause episode" : "Play episode"}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-slate-950 shadow-lg shadow-white/10 transition hover:bg-indigo-100 active:scale-95 sm:h-12 sm:w-12"
          >
            {isPlaying ? (
              <Pause className="h-5 w-5 fill-current" />
            ) : (
              <Play className="ml-0.5 h-5 w-5 fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSkipSeconds(15)}
            aria-label="Skip forward 15 seconds"
            className="relative flex h-9 w-9 items-center justify-center rounded-xl text-slate-200 transition hover:bg-white/10 active:scale-95 sm:h-10 sm:w-10"
          >
            <RotateCw className="h-5 w-5" />
            <span className="absolute text-[9px] font-bold">15</span>
          </button>
        </div>

        {/* Right Actions: Always-visible Unpack CTA + separated Mark as Played + Cast */}
        <div
          className={`flex shrink-0 items-center justify-end gap-1.5 sm:gap-2.5 ${
            variant === "docked" ? "sm:flex-1" : "ml-1 sm:ml-3"
          }`}
        >
          <button
            type="button"
            onClick={onPauseAndArgue}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-2xl bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400 px-3 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-amber-500/25 transition hover:brightness-110 active:scale-[0.98] sm:gap-2 sm:px-5 sm:py-2.5 sm:text-sm"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span>Unpack</span>
          </button>

          <span className="hidden h-6 w-px bg-white/10 sm:block" aria-hidden="true" />

          <button
            type="button"
            onClick={onMarkAsPlayed}
            title={isPlayed ? "Marked as played" : "Mark as played"}
            aria-label={isPlayed ? "Marked as played" : "Mark as played"}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition active:scale-95 sm:h-10 sm:w-10 ${
              isPlayed
                ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-300"
                : "border-white/10 bg-white/5 text-slate-300 hover:border-emerald-400/40 hover:bg-emerald-500/15 hover:text-emerald-200"
            }`}
          >
            <CheckCheck className="h-4 w-4" />
          </button>

          {onCastClick && variant === "docked" && (
            <button
              type="button"
              onClick={onCastClick}
              title={
                isCasting && castDeviceName
                  ? `Casting to ${castDeviceName} (click to manage)`
                  : "Cast to device"
              }
              aria-label={isCasting ? "Manage Cast connection" : "Cast to device"}
              className={`hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition active:scale-95 sm:flex ${
                isCasting
                  ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-200"
                  : "border-white/10 bg-white/5 text-slate-300 hover:border-cyan-400/40 hover:bg-cyan-500/15 hover:text-cyan-200"
              }`}
            >
              <Cast className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </>
  );

  if (variant === "inline") {
    return <div className="w-full max-w-lg pt-5">{controlsContent}</div>;
  }

  return (
    <div
      aria-hidden={!visible}
      className={`fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0d1017]/95 backdrop-blur-xl transition-transform duration-300 ease-out ${
        visible ? "translate-y-0" : "pointer-events-none translate-y-full"
      }`}
    >
      <div className="mx-auto max-w-4xl px-3 pt-2.5 pb-[calc(0.85rem+env(safe-area-inset-bottom))] sm:px-4">
        {controlsContent}
      </div>
    </div>
  );
}

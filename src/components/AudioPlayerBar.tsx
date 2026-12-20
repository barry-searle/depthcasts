"use client";

import React, { useState } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Sparkles,
  Gauge,
  CheckCheck,
  Cast,
  Moon,
  ListMusic,
} from "lucide-react";
import { EpisodeRecord } from "@/lib/types";
import { formatTimeMs } from "@/lib/time";

export type SleepTimerSelection =
  | { mode: "off" }
  | { mode: "minutes"; minutes: number }
  | { mode: "end_of_episode" };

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
  variant?: "docked" | "mini" | "inline";
  visible?: boolean;
  onExpandPlayer?: () => void;
  isCasting?: boolean;
  castDeviceName?: string | null;
  onCastClick?: () => void;
  sleepTimerLabel?: string | null;
  onSelectSleepTimer?: (selection: SleepTimerSelection) => void;
  queueCount?: number;
  onOpenUpNextDrawer?: () => void;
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
  onExpandPlayer,
  isCasting = false,
  castDeviceName = null,
  onCastClick,
  sleepTimerLabel = null,
  onSelectSleepTimer,
  queueCount = 0,
  onOpenUpNextDrawer,
}: AudioPlayerBarProps) {
  const [sleepMenuOpen, setSleepMenuOpen] = useState(false);
  const safeDuration = Math.max(durationMs, 1000);
  const progressPct = Math.min(100, Math.max(0, (currentTimeMs / safeDuration) * 100));

  // Persistent Pocket Casts-style pinned Mini-Player (shown on Podcasts / Up Next / Discover / Profile)
  if (variant === "mini") {
    return (
      <div
        aria-hidden={!visible}
        className={`fixed inset-x-0 bottom-0 z-30 border-t border-white/15 bg-[#0d111a]/95 backdrop-blur-xl transition-transform duration-300 ease-out ${
          visible ? "translate-y-0" : "pointer-events-none translate-y-full"
        }`}
      >
        {/* Thin top progress hairline */}
        <div className="h-0.5 w-full bg-white/10">
          <div
            className="h-full bg-indigo-400 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2.5 px-3 pt-2 pb-[calc(0.65rem+env(safe-area-inset-bottom))] sm:px-4">
          <button
            type="button"
            onClick={onExpandPlayer}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left transition hover:opacity-90"
            title="Expand Now Playing"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={episode.artworkUrl || "/icons/icon-192.png"}
              alt={episode.podcastTitle}
              className="h-11 w-11 shrink-0 rounded-xl object-cover shadow ring-1 ring-white/15"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-white sm:text-sm">{episode.title}</p>
              <p className="truncate text-[11px] text-slate-400">
                {episode.podcastTitle} · {formatTimeMs(currentTimeMs)} / {formatTimeMs(safeDuration)}
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? "Pause episode" : "Play episode"}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-slate-950 shadow transition hover:bg-indigo-100 active:scale-95"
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
              className="relative hidden h-10 w-10 items-center justify-center rounded-xl text-slate-200 transition hover:bg-white/10 sm:flex"
            >
              <RotateCw className="h-5 w-5" />
              <span className="absolute text-[9px] font-bold">15</span>
            </button>

            <button
              type="button"
              onClick={onPauseAndArgue}
              className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400 px-3.5 text-xs font-bold text-slate-950 shadow-md shadow-amber-500/20 transition hover:brightness-110 active:scale-95 sm:px-4 sm:text-sm"
            >
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>Unpack</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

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

      {/* Main Controls Row: Transport controls on the left, Unpack + Mark as Played on the right */}
      <div className="flex items-center justify-between gap-1.5 sm:gap-2">
        {/* Left: Transport Controls (Speed, -15s, Play/Pause, +15s) — +30% larger touch targets */}
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-2">
          <button
            type="button"
            onClick={onCycleSpeed}
            aria-label={`Playback speed ${playbackRate}x`}
            className="inline-flex h-10 min-w-[2.25rem] items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/5 px-1.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/10 sm:h-11 sm:min-w-[3.4rem] sm:px-2.5 sm:text-xs"
          >
            <Gauge className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
            {playbackRate}x
          </button>

          <button
            type="button"
            onClick={() => onSkipSeconds(-15)}
            aria-label="Rewind 15 seconds"
            className="relative flex h-[46px] w-[46px] items-center justify-center rounded-2xl text-slate-200 transition hover:bg-white/10 active:scale-95 sm:h-[52px] sm:w-[52px]"
          >
            <RotateCcw className="h-[26px] w-[26px] sm:h-[28px] sm:w-[28px]" />
            <span className="absolute text-[10px] font-bold sm:text-[11px]">15</span>
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? "Pause episode" : "Play episode"}
            className="flex h-[56px] w-[56px] items-center justify-center rounded-full bg-white text-slate-950 shadow-lg shadow-white/10 transition hover:bg-indigo-100 active:scale-95 sm:h-[62px] sm:w-[62px]"
          >
            {isPlaying ? (
              <Pause className="h-[26px] w-[26px] fill-current sm:h-7 sm:w-7" />
            ) : (
              <Play className="ml-0.5 h-[26px] w-[26px] fill-current sm:h-7 sm:w-7" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSkipSeconds(15)}
            aria-label="Skip forward 15 seconds"
            className="relative flex h-[46px] w-[46px] items-center justify-center rounded-2xl text-slate-200 transition hover:bg-white/10 active:scale-95 sm:h-[52px] sm:w-[52px]"
          >
            <RotateCw className="h-[26px] w-[26px] sm:h-[28px] sm:w-[28px]" />
            <span className="absolute text-[10px] font-bold sm:text-[11px]">15</span>
          </button>

          {/* Sleep Timer Popover (Pocket Casts-style) */}
          {onSelectSleepTimer && (
            <div className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => setSleepMenuOpen((v) => !v)}
                title={sleepTimerLabel ? `Sleep timer: ${sleepTimerLabel}` : "Sleep timer"}
                aria-label="Sleep timer"
                className={`inline-flex h-11 items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold transition ${
                  sleepTimerLabel
                    ? "border-indigo-400/50 bg-indigo-500/20 text-indigo-200"
                    : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                {sleepTimerLabel && <span>{sleepTimerLabel}</span>}
              </button>

              {sleepMenuOpen && (
                <div className="absolute bottom-13 left-0 z-50 w-44 rounded-2xl border border-white/15 bg-[#121622] p-1.5 shadow-2xl">
                  <p className="px-2.5 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    Sleep Timer
                  </p>
                  {(
                    [
                      { label: "Off", sel: { mode: "off" } },
                      { label: "15 minutes", sel: { mode: "minutes", minutes: 15 } },
                      { label: "30 minutes", sel: { mode: "minutes", minutes: 30 } },
                      { label: "45 minutes", sel: { mode: "minutes", minutes: 45 } },
                      { label: "60 minutes", sel: { mode: "minutes", minutes: 60 } },
                      { label: "End of episode", sel: { mode: "end_of_episode" } },
                    ] as Array<{ label: string; sel: SleepTimerSelection }>
                  ).map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => {
                        onSelectSleepTimer(opt.sel);
                        setSleepMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs text-slate-200 transition hover:bg-white/10 hover:text-white"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Up Next Quick Drawer Button */}
          {onOpenUpNextDrawer && (
            <button
              type="button"
              onClick={onOpenUpNextDrawer}
              title="Open Up Next queue drawer"
              aria-label="Open Up Next queue drawer"
              className="relative hidden h-11 items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white md:inline-flex"
            >
              <ListMusic className="h-3.5 w-3.5" />
              {queueCount > 0 && (
                <span className="rounded-full bg-indigo-500/25 px-1.5 py-0.5 text-[10px] text-indigo-200">
                  {queueCount}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Center (lg+ only): Compact episode title without shifting left/right alignment */}
        {variant === "docked" && (
          <div className="hidden min-w-0 flex-1 px-3 text-center lg:block">
            <p className="truncate text-xs font-semibold text-white">{episode.title}</p>
            <p className="truncate text-[11px] text-slate-400">
              {isCasting && castDeviceName
                ? `Casting to ${castDeviceName}`
                : episode.podcastTitle}
            </p>
          </div>
        )}

        {/* Right: +30% larger Unpack CTA + separated Mark as Played + Cast */}
        <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-2.5">
          <button
            type="button"
            onClick={onPauseAndArgue}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-2xl bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400 px-3.5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/25 transition hover:brightness-110 active:scale-[0.98] sm:gap-2 sm:px-6 sm:py-3.5 sm:text-base"
          >
            <Sparkles className="h-[18px] w-[18px] shrink-0 sm:h-5 sm:w-5" />
            <span>Unpack</span>
          </button>

          <span className="hidden h-7 w-px bg-white/10 sm:block" aria-hidden="true" />

          <button
            type="button"
            onClick={onMarkAsPlayed}
            title={isPlayed ? "Marked as played" : "Mark as played"}
            aria-label={isPlayed ? "Marked as played" : "Mark as played"}
            className={`flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-2xl border transition active:scale-95 sm:h-[52px] sm:w-[52px] ${
              isPlayed
                ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-300"
                : "border-white/10 bg-white/5 text-slate-300 hover:border-emerald-400/40 hover:bg-emerald-500/15 hover:text-emerald-200"
            }`}
          >
            <CheckCheck className="h-[21px] w-[21px] sm:h-[22px] sm:w-[22px]" />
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
              className={`hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl border transition active:scale-95 sm:flex ${
                isCasting
                  ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-200"
                  : "border-white/10 bg-white/5 text-slate-300 hover:border-cyan-400/40 hover:bg-cyan-500/15 hover:text-cyan-200"
              }`}
            >
              <Cast className="h-5 w-5" />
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

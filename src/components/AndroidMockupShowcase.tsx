"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  AudioWaveform,
  BatteryFull,
  CheckCircle2,
  Headphones,
  LayoutGrid,
  ListMusic,
  Lock,
  Mic,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  ShieldCheck,
  Signal,
  Smartphone,
  Sparkles,
  Users,
  Volume2,
  Wifi,
  X,
} from "lucide-react";

type ScreenKey =
  | "signin"
  | "player"
  | "unpack"
  | "nextup"
  | "search"
  | "following"
  | "lockscreen";

const SCREEN_META: { key: ScreenKey; label: string; subtitle: string }[] = [
  {
    key: "signin",
    label: "1. Google Sign-In",
    subtitle: "Android Credential Manager + Firestore RBAC allowlist",
  },
  {
    key: "player",
    label: "2. Player (Split / Art / Text)",
    subtitle: "Media3 playback, synced transcript, Highlights & Unpack CTA",
  },
  {
    key: "unpack",
    label: "3. Unpack Voice Drawer",
    subtitle: "Anchored at 42:18 · Gemini streaming + Chirp 3: HD TTS",
  },
  {
    key: "nextup",
    label: "4. Next Up Queue",
    subtitle: "Live Whisper transcription progress + ready episode library",
  },
  {
    key: "search",
    label: "5. Search",
    subtitle: "Instant local transcript & iTunes podcast catalog discovery",
  },
  {
    key: "following",
    label: "6. Following",
    subtitle: "Auto-polled RSS subscriptions synced with Firestore",
  },
  {
    key: "lockscreen",
    label: "7. Lock Screen & Media3",
    subtitle: "Material You media notification, Pixel Buds & car controls",
  },
];

function PixelPhoneFrame({
  title,
  subtitle,
  children,
  large = false,
}: {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  large?: boolean;
}) {
  return (
    <div className="flex flex-col items-center">
      {title && (
        <div className="mb-3 text-center">
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
        </div>
      )}
      <div
        className={`relative flex flex-col overflow-hidden rounded-[44px] border-[6px] border-slate-700/80 bg-[#090b10] shadow-[0_24px_70px_rgba(0,0,0,0.75)] ring-1 ring-white/10 ${
          large ? "h-[740px] w-[356px]" : "h-[640px] w-[310px]"
        }`}
      >
        {/* Pixel 11 Pro XL Status Bar + Centered Punch-Hole Camera */}
        <div className="relative flex items-center justify-between px-6 pt-3 pb-1.5 text-[11px] font-semibold text-slate-200">
          <span>9:41</span>
          <div className="absolute left-1/2 top-2.5 h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-black ring-1 ring-slate-700" />
          <div className="flex items-center gap-1.5 text-slate-300">
            <Signal className="h-3 w-3" />
            <Wifi className="h-3 w-3" />
            <BatteryFull className="h-3.5 w-3.5" />
          </div>
        </div>

        {/* Screen Content */}
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {children}
        </div>

        {/* Android Gesture Bar */}
        <div className="flex justify-center bg-[#090b10] py-2">
          <div className="h-1 w-24 rounded-full bg-white/30" />
        </div>
      </div>
    </div>
  );
}

function AndroidBottomNav({
  active,
  onSelect,
}: {
  active: "player" | "nextup" | "search" | "following";
  onSelect?: (tab: ScreenKey) => void;
}) {
  const items: { key: "player" | "nextup" | "search" | "following"; label: string; icon: React.ReactNode }[] = [
    { key: "player", label: "Player", icon: <Headphones className="h-4 w-4" /> },
    { key: "nextup", label: "Next Up", icon: <ListMusic className="h-4 w-4" /> },
    { key: "search", label: "Search", icon: <Search className="h-4 w-4" /> },
    { key: "following", label: "Following", icon: <Users className="h-4 w-4" /> },
  ];
  return (
    <div className="grid grid-cols-4 border-t border-white/10 bg-[#111520] px-2 py-1.5">
      {items.map((item) => {
        const isActive = item.key === active;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onSelect?.(item.key)}
            className="flex flex-col items-center gap-0.5 py-0.5 text-[10px] transition"
          >
            <div
              className={`flex h-6 w-12 items-center justify-center rounded-full ${
                isActive ? "bg-indigo-500/25 text-sky-300" : "text-slate-500"
              }`}
            >
              {item.icon}
            </div>
            <span className={isActive ? "font-semibold text-sky-300" : "text-slate-500"}>
              {item.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function SignInScreenMock({ onContinue }: { onContinue?: () => void }) {
  return (
    <div className="flex flex-1 flex-col justify-between bg-gradient-to-b from-[#0f1422] via-[#090b10] to-[#090b10] p-5">
      <div className="mt-8 flex flex-col items-center text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-400 shadow-lg shadow-indigo-500/30">
          <AudioWaveform className="h-8 w-8 text-white" />
        </div>
        <h4 className="mt-4 text-xl font-bold text-white">Depthcasts</h4>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
          Listen to podcasts and pause anytime to Unpack ideas with an AI sparring partner.
        </p>
      </div>

      {/* Android Credential Manager Bottom Sheet Preview */}
      <div className="rounded-3xl border border-white/10 bg-[#151a27] p-4 shadow-2xl">
        <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-300">
          <ShieldCheck className="h-4 w-4 text-sky-400" />
          <span>Sign in to Depthcasts with Google</span>
        </div>
        <div className="mt-3 space-y-2">
          <button
            type="button"
            onClick={onContinue}
            className="flex w-full items-center gap-3 rounded-2xl border border-indigo-400/40 bg-indigo-500/15 p-2.5 text-left transition hover:bg-indigo-500/25"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-500 text-xs font-bold text-white">
              BS
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-white">Barry Searle</p>
              <p className="truncate text-[10px] text-slate-400">barry.searle@gmail.com · Admin</p>
            </div>
          </button>

          <button
            type="button"
            onClick={onContinue}
            className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-2.5 text-left transition hover:bg-white/[0.07]"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-500 text-xs font-bold text-slate-950">
              GS
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-white">Gabriela Searle</p>
              <p className="truncate text-[10px] text-slate-400">gabriela.searle@gmail.com · Listener</p>
            </div>
          </button>
        </div>

        <button
          type="button"
          onClick={onContinue}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500 to-sky-400 py-2.5 text-xs font-semibold text-white shadow-md"
        >
          <Lock className="h-3.5 w-3.5" />
          <span>Continue as Barry</span>
        </button>
      </div>
    </div>
  );
}

function PlayerScreenMock({
  onSelectTab,
  onOpenUnpack,
}: {
  onSelectTab?: (tab: ScreenKey) => void;
  onOpenUnpack?: () => void;
}) {
  const [mode, setMode] = useState<"split" | "art" | "text">("split");
  const [highlights, setHighlights] = useState(true);
  const [playing, setPlaying] = useState(true);

  return (
    <div className="flex flex-1 flex-col">
      {/* Top Bar */}
      <div className="flex items-center justify-between px-4 py-2">
        <div className="flex items-center gap-1.5">
          <AudioWaveform className="h-4 w-4 text-sky-400" />
          <span className="text-sm font-bold text-white">Depthcasts</span>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#141824] p-0.5 text-[10px]">
          {(["split", "art", "text"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-lg px-2 py-0.5 font-medium capitalize ${
                mode === m ? "bg-indigo-500/35 text-white" : "text-slate-400"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* Highlights Toggle */}
      <div className="flex justify-end px-4 pb-1.5">
        <button
          type="button"
          onClick={() => setHighlights((h) => !h)}
          className="flex items-center gap-1.5 text-[10px] text-slate-300"
        >
          <span>Highlights</span>
          <span
            className={`inline-flex h-3.5 w-6 items-center rounded-full p-0.5 transition ${
              highlights ? "bg-indigo-500" : "bg-slate-700"
            }`}
          >
            <span
              className={`h-2.5 w-2.5 rounded-full bg-white transition ${
                highlights ? "translate-x-2.5" : "translate-x-0"
              }`}
            />
          </span>
        </button>
      </div>

      {/* Episode Header Card */}
      {mode !== "text" && (
        <div className="mx-3.5 mb-2 flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#141824] p-2.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-violet-600 to-sky-500 text-xs font-bold text-white">
            BT
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">
              Is OpenAI Stuck?, AI Security
            </p>
            <p className="truncate text-[10px] text-slate-400">Big Technology Podcast</p>
          </div>
          <span className="rounded-lg border border-white/10 bg-[#1d2334] px-2 py-1 text-[10px] font-semibold text-sky-300">
            1.5×
          </span>
        </div>
      )}

      {/* Synced Transcript */}
      {mode !== "art" ? (
        <div className="flex-1 space-y-2 overflow-y-auto px-3.5 py-1 text-[11px] leading-relaxed">
          <div className="px-2 py-1 text-slate-400">
            <span className="mr-1.5 font-mono text-[10px] text-slate-500">41:56</span>
            Early scaling curves looked predictable until inference compute shifted the bottleneck.
          </div>

          <div
            className={`rounded-xl px-2.5 py-1.5 ${
              highlights
                ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-100"
                : "text-slate-300"
            }`}
          >
            <div className="mb-0.5 flex items-center justify-between">
              <span className="font-mono text-[10px] text-emerald-300">42:10 · Host</span>
              {highlights && (
                <span className="rounded bg-emerald-500/20 px-1.5 text-[9px] text-emerald-300">
                  Positive
                </span>
              )}
            </div>
            What surprised everyone was how quickly reasoning models unlocked verifiable workflows.
          </div>

          <div className="flex gap-2 rounded-xl border border-indigo-400/50 bg-[#192033] px-2.5 py-2 text-white">
            <div className="w-1 shrink-0 rounded-full bg-indigo-400" />
            <div className="min-w-0 flex-1">
              <div className="mb-0.5 flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold text-sky-300">
                  42:18 · Guest
                </span>
                <button
                  type="button"
                  onClick={onOpenUnpack}
                  className="rounded-md bg-amber-400/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300"
                >
                  Unpack
                </button>
              </div>
              Emergent reasoning accelerates once test-time compute crosses a critical threshold.
            </div>
          </div>

          <div
            className={`rounded-xl px-2.5 py-1.5 ${
              highlights
                ? "border border-sky-500/30 bg-sky-500/10 text-sky-100"
                : "text-slate-400"
            }`}
          >
            <span className="mr-1.5 font-mono text-[10px] text-sky-300">42:34</span>
            Yet enterprise adoption still lags because verification and latency matter more than benchmarks.
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center px-6">
          <div className="flex h-44 w-44 items-center justify-center rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-sky-500 shadow-2xl shadow-indigo-500/25">
            <AudioWaveform className="h-16 w-16 text-white/90" />
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-white">
            Is OpenAI Stuck?, AI Security
          </p>
          <p className="text-[11px] text-slate-400">Big Technology Podcast</p>
        </div>
      )}

      {/* Docked Transport Bar */}
      <div className="rounded-t-3xl border-t border-white/10 bg-[#141824] px-4 pt-2.5 pb-3">
        <div className="h-1 w-full rounded-full bg-slate-700">
          <div className="h-1 w-1/3 rounded-full bg-gradient-to-r from-indigo-400 to-sky-400" />
        </div>
        <div className="mt-1 flex justify-between font-mono text-[9px] text-slate-400">
          <span>42:18</span>
          <span>1:04:12</span>
        </div>

        <div className="mt-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-slate-300" />
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-950 shadow"
            >
              {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 fill-current" />}
            </button>
            <RotateCw className="h-4 w-4 text-slate-300" />
          </div>

          <button
            type="button"
            onClick={onOpenUnpack}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-sky-400 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-sky-500/25"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Unpack</span>
          </button>
        </div>
      </div>

      <AndroidBottomNav active="player" onSelect={onSelectTab} />
    </div>
  );
}

function UnpackDrawerMock({ onResume }: { onResume?: () => void }) {
  return (
    <div className="relative flex flex-1 flex-col bg-[#090b10]">
      {/* Dimmed Player Top Peek */}
      <div className="flex items-center justify-between px-4 py-2 opacity-40">
        <div className="flex items-center gap-1.5">
          <AudioWaveform className="h-4 w-4 text-sky-400" />
          <span className="text-xs font-bold text-white">Depthcasts</span>
        </div>
        <span className="text-[10px] text-slate-400">1.5×</span>
      </div>

      {/* Elevated Bottom Sheet */}
      <div className="flex flex-1 flex-col rounded-t-[28px] border-t border-white/15 bg-[#141824] px-4 pt-2.5 pb-3 shadow-2xl">
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/20" />

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-amber-400" />
              <span className="text-sm font-bold text-white">Unpack</span>
              <span className="rounded-md bg-indigo-500/25 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                @42:18
              </span>
            </div>
            <p className="mt-0.5 text-[10px] text-slate-400">90s Context · Full Transcript</p>
          </div>
          <div className="flex items-center gap-1.5 text-slate-300">
            <Volume2 className="h-4 w-4 text-sky-400" />
            <button type="button" onClick={onResume}>
              <X className="h-4 w-4 text-slate-400" />
            </button>
          </div>
        </div>

        {/* Quoted Snippet */}
        <div className="mt-2.5 rounded-2xl border border-white/10 bg-[#1a2030] p-2.5 text-[11px] italic text-slate-300">
          “Emergent reasoning accelerates once test-time compute crosses a critical threshold.”
        </div>

        {/* Conversation */}
        <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto">
          <div className="ml-auto max-w-[85%] rounded-2xl bg-indigo-500 px-3 py-2 text-[11px] text-white">
            Wait — doesn’t that contradict what he said earlier about scaling limits?
          </div>

          <div className="max-w-[92%] rounded-2xl border border-sky-400/35 bg-[#192233] p-3 text-[11px] leading-relaxed text-slate-100">
            <p className="mb-1 text-[10px] font-semibold text-sky-300">
              AI Sparring Partner
            </p>
            Good catch — at <span className="font-mono text-sky-300">14:32</span> he argued
            pre-training hits data plateaus, whereas here he shifts to test-time search scaling.
            <div className="mt-2 flex items-center gap-2 rounded-xl bg-black/25 px-2.5 py-1.5 text-[10px] text-sky-300">
              <AudioWaveform className="h-3.5 w-3.5 animate-pulse" />
              <span>Chirp 3: HD · Speaking</span>
            </div>
          </div>
        </div>

        {/* Input & Voice Row */}
        <div className="mt-2 flex items-center gap-2 rounded-2xl border border-white/10 bg-[#090b10] px-3 py-2 text-[11px] text-slate-500">
          <span className="flex-1">Ask or reply…</span>
          <Send className="h-3.5 w-3.5 text-indigo-400" />
        </div>

        <div className="mt-2.5 flex items-center justify-between">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-indigo-500 to-sky-400 px-3.5 py-2 text-[11px] font-semibold text-white">
            <Mic className="h-3.5 w-3.5" />
            <span>Listening…</span>
          </div>
          <button
            type="button"
            onClick={onResume}
            className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#1d2436] px-3 py-2 text-[11px] font-medium text-slate-200"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Resume (−5s)</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function NextUpScreenMock({ onSelectTab }: { onSelectTab?: (tab: ScreenKey) => void }) {
  const episodes = [
    { title: "Can Muse Replace The iPhone?", show: "Big Technology Podcast", segs: "569 segments · Ready" },
    { title: "#506 – Threat of Superintelligent AI", show: "Lex Fridman Podcast", segs: "2,397 segments · Ready" },
    { title: "Superintelligence by 2028?", show: "Machine Gods", segs: "954 segments · Ready" },
  ];

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center justify-between px-4 py-2.5">
        <span className="text-sm font-bold text-white">Next Up</span>
        <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
          4 Episodes
        </span>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto px-3.5 pb-3">
        {/* Active Transcribing Card */}
        <div className="rounded-2xl border border-sky-400/35 bg-sky-500/10 p-3">
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-semibold text-sky-300">Transcribing · Cloud Run RTX</span>
            <span className="font-mono text-sky-200">68%</span>
          </div>
          <p className="mt-1 text-xs font-semibold text-white">
            Jensen Grilled, Nvidia Under Fire
          </p>
          <p className="text-[10px] text-slate-400">All-In Podcast · ~14s remaining</p>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-800">
            <div className="h-1.5 w-2/3 rounded-full bg-gradient-to-r from-indigo-400 to-sky-400" />
          </div>
        </div>

        {/* Ready Queue */}
        {episodes.map((ep) => (
          <button
            key={ep.title}
            type="button"
            onClick={() => onSelectTab?.("player")}
            className="flex w-full items-center gap-2.5 rounded-2xl border border-white/10 bg-[#141824] p-2.5 text-left transition hover:border-indigo-400/40"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1f2639] text-indigo-300">
              <Play className="h-4 w-4 fill-current" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-white">{ep.title}</p>
              <p className="truncate text-[10px] text-slate-400">{ep.show}</p>
              <p className="mt-0.5 text-[9px] text-emerald-400">{ep.segs}</p>
            </div>
          </button>
        ))}
      </div>

      <AndroidBottomNav active="nextup" onSelect={onSelectTab} />
    </div>
  );
}

function SearchScreenMock({ onSelectTab }: { onSelectTab?: (tab: ScreenKey) => void }) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="px-4 py-2.5">
        <span className="text-sm font-bold text-white">Search</span>
        <div className="mt-2 flex items-center gap-2 rounded-2xl border border-indigo-400/40 bg-[#141824] px-3 py-2 text-xs text-white">
          <Search className="h-3.5 w-3.5 text-sky-400" />
          <span>AI Agents &amp; Scaling</span>
        </div>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto px-3.5 pb-3">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Podcast Results
        </p>
        {[
          { name: "Big Technology Podcast", host: "Alex Kantrowitz", followed: true },
          { name: "Hard Fork", host: "The New York Times", followed: false },
          { name: "Dwarkesh Podcast", host: "Dwarkesh Patel", followed: false },
        ].map((show) => (
          <div
            key={show.name}
            className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#141824] p-2.5"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-slate-700 to-slate-800 text-xs font-bold text-white">
              {show.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-white">{show.name}</p>
              <p className="truncate text-[10px] text-slate-400">{show.host}</p>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                show.followed
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-indigo-500/20 text-sky-300"
              }`}
            >
              {show.followed ? (
                <>
                  <CheckCircle2 className="h-3 w-3" /> Following
                </>
              ) : (
                <>
                  <Plus className="h-3 w-3" /> Follow
                </>
              )}
            </span>
          </div>
        ))}
      </div>

      <AndroidBottomNav active="search" onSelect={onSelectTab} />
    </div>
  );
}

function FollowingScreenMock({ onSelectTab }: { onSelectTab?: (tab: ScreenKey) => void }) {
  const shows = [
    { name: "Big Technology Podcast", status: "New episode auto-queued", fresh: true },
    { name: "Lex Fridman Podcast", status: "Up to date · Checked 2m ago", fresh: false },
    { name: "All-In Podcast", status: "Up to date · Checked 2m ago", fresh: false },
    { name: "Machine Gods", status: "Up to date · Checked 2m ago", fresh: false },
  ];

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center justify-between px-4 py-2.5">
        <span className="text-sm font-bold text-white">Following</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1 text-[10px] text-slate-300">
          <RefreshCw className="h-3 w-3 text-sky-400" /> Auto-poll 5m
        </span>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto px-3.5 pb-3">
        {shows.map((s) => (
          <button
            key={s.name}
            type="button"
            onClick={() => onSelectTab?.("nextup")}
            className="flex w-full items-center gap-2.5 rounded-2xl border border-white/10 bg-[#141824] p-3 text-left"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20 text-xs font-bold text-sky-300">
              {s.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-white">{s.name}</p>
              <p className={`text-[10px] ${s.fresh ? "text-emerald-300" : "text-slate-400"}`}>
                {s.status}
              </p>
            </div>
            {s.fresh && <span className="h-2 w-2 rounded-full bg-emerald-400" />}
          </button>
        ))}
      </div>

      <AndroidBottomNav active="following" onSelect={onSelectTab} />
    </div>
  );
}

function LockScreenMock({ onOpenUnpack }: { onOpenUnpack?: () => void }) {
  return (
    <div className="flex flex-1 flex-col justify-between bg-gradient-to-b from-[#131a2e] via-[#0b0f1a] to-[#090b10] px-4 py-6">
      <div className="text-center">
        <p className="text-[11px] font-medium text-slate-300">Tue, Dec 8</p>
        <p className="mt-1 text-6xl font-light tracking-tight text-white">9:41</p>
      </div>

      {/* Android Material You Media3 Lock Screen Card */}
      <div className="rounded-3xl border border-white/15 bg-[#1b2236]/95 p-4 shadow-2xl backdrop-blur-md">
        <div className="flex items-center justify-between text-[10px] text-sky-300">
          <span className="inline-flex items-center gap-1 font-semibold">
            <AudioWaveform className="h-3 w-3" /> Depthcasts
          </span>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9px] text-slate-200">
            Pixel Buds Pro
          </span>
        </div>

        <div className="mt-3 flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-400 text-xs font-bold text-white">
            BT
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-white">
              Is OpenAI Stuck?, AI Security
            </p>
            <p className="truncate text-[10px] text-slate-400">Big Technology Podcast</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-sky-300 text-slate-950">
            <Pause className="h-5 w-5" />
          </div>
        </div>

        <div className="mt-3 flex items-center gap-2 text-[9px] text-slate-400">
          <span>42:18</span>
          <div className="h-1 flex-1 rounded-full bg-slate-700">
            <div className="h-1 w-2/5 rounded-full bg-sky-300" />
          </div>
          <span>1:04:12</span>
        </div>

        <div className="mt-3 flex items-center justify-around text-slate-200">
          <RotateCcw className="h-4 w-4" />
          <button
            type="button"
            onClick={onOpenUnpack}
            className="inline-flex items-center gap-1 rounded-full bg-indigo-500/30 px-3 py-1 text-[10px] font-semibold text-sky-200"
          >
            <Sparkles className="h-3 w-3" /> Unpack
          </button>
          <RotateCw className="h-4 w-4" />
        </div>
      </div>

      <div className="text-center text-[10px] text-slate-500">
        Media3 · Android Auto &amp; Lock Screen Ready
      </div>
    </div>
  );
}

export function AndroidMockupShowcase() {
  const [viewMode, setViewMode] = useState<"gallery" | "interactive">("gallery");
  const [activeScreen, setActiveScreen] = useState<ScreenKey>("player");

  const renderScreen = (key: ScreenKey, interactive: boolean) => {
    const go = interactive ? (next: ScreenKey) => setActiveScreen(next) : undefined;
    switch (key) {
      case "signin":
        return <SignInScreenMock onContinue={go ? () => go("player") : undefined} />;
      case "player":
        return (
          <PlayerScreenMock
            onSelectTab={go}
            onOpenUnpack={go ? () => go("unpack") : undefined}
          />
        );
      case "unpack":
        return <UnpackDrawerMock onResume={go ? () => go("player") : undefined} />;
      case "nextup":
        return <NextUpScreenMock onSelectTab={go} />;
      case "search":
        return <SearchScreenMock onSelectTab={go} />;
      case "following":
        return <FollowingScreenMock onSelectTab={go} />;
      case "lockscreen":
        return <LockScreenMock onOpenUnpack={go ? () => go("unpack") : undefined} />;
    }
  };

  return (
    <div className="min-h-screen bg-[#090b10] text-slate-100">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#090b10]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to App
            </Link>
            <div>
              <h1 className="text-base font-bold text-white sm:text-lg">
                Depthcasts Android Mockup (Pixel 11 Pro XL)
              </h1>
              <p className="text-xs text-slate-400">
                All 7 native Jetpack Compose + Media3 screens · Clickable prototype &amp; full gallery
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 rounded-2xl border border-white/10 bg-[#141824] p-1">
            <button
              type="button"
              onClick={() => setViewMode("gallery")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === "gallery"
                  ? "bg-indigo-500 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              All 7 Screens
            </button>
            <button
              type="button"
              onClick={() => setViewMode("interactive")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === "interactive"
                  ? "bg-indigo-500 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              Interactive Phone
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {viewMode === "gallery" ? (
          <div className="grid grid-cols-1 gap-10 md:grid-cols-2 xl:grid-cols-3">
            {SCREEN_META.map((s) => (
              <PixelPhoneFrame key={s.key} title={s.label} subtitle={s.subtitle}>
                {renderScreen(s.key, false)}
              </PixelPhoneFrame>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-8 lg:flex-row lg:items-start lg:justify-center">
            {/* Screen Selector Sidebar */}
            <div className="w-full max-w-xs space-y-2">
              <p className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Jump to Screen
              </p>
              {SCREEN_META.map((s) => {
                const isSelected = activeScreen === s.key;
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setActiveScreen(s.key)}
                    className={`w-full rounded-2xl border p-3 text-left transition ${
                      isSelected
                        ? "border-indigo-400/60 bg-indigo-500/15 text-white"
                        : "border-white/10 bg-[#141824] text-slate-300 hover:border-white/20"
                    }`}
                  >
                    <p className="text-xs font-semibold">{s.label}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">{s.subtitle}</p>
                  </button>
                );
              })}
            </div>

            {/* Interactive Pixel 11 Pro XL */}
            <PixelPhoneFrame large>
              {renderScreen(activeScreen, true)}
            </PixelPhoneFrame>
          </div>
        )}
      </main>
    </div>
  );
}

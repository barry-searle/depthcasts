"use client";

import React, { useEffect, useState } from "react";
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
} from "lucide-react";
import { EpisodeRecord } from "@/lib/types";

interface ProfileViewProps {
  followedCount: number;
  episodes: EpisodeRecord[];
  queueCount: number;
  playedCount: number;
  totalListeningSec: number;
  unpackTurnCount: number;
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
  onOpenAdvancedTab,
}: ProfileViewProps) {
  const [userInfo, setUserInfo] = useState<CurrentUserInfo | null>(null);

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

  const handleSignOut = async () => {
    await fetch("/api/admin/auth/logout", { method: "POST" }).catch(() => {});
    window.location.href = "/login";
  };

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
            <p className="text-[11px] text-slate-400">Downloaded</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 p-3 text-center">
            <Clock className="mx-auto h-4 w-4 text-sky-300" />
            <p className="mt-1.5 text-xl font-bold text-white">{queueCount}</p>
            <p className="text-[11px] text-slate-400">Up Next</p>
          </div>
        </div>
      </section>

      {/* Listening Analytics (Extensible Foundation) */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-sky-300">
          <BarChart3 className="h-4 w-4" />
          <span>Listening Analytics</span>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Your Depthcasts library &amp; Unpack activity overview.
        </p>

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <p className="text-[11px] text-slate-400">Listening Time</p>
            <p className="mt-1 text-lg font-bold text-white">{formattedListeningTime}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <p className="text-[11px] text-slate-400">Played</p>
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

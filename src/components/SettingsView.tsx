"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Sliders,
  MessageSquare,
  Mic,
  Smartphone,
  ShieldCheck,
  Volume2,
  Square,
  Check,
  Loader2,
} from "lucide-react";
import {
  CloudVoiceOption,
  VoiceSettings,
  saveVoiceSettings,
} from "@/lib/voice-settings";

interface SettingsViewProps {
  voiceSettings: VoiceSettings;
  onVoiceSettingsChange: (next: VoiceSettings) => void;
}

export function SettingsView({
  voiceSettings,
  onVoiceSettingsChange,
}: SettingsViewProps) {
  const [enabledVoices, setEnabledVoices] = useState<CloudVoiceOption[]>([]);
  const [loadingVoices, setLoadingVoices] = useState(true);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const update = (patch: Partial<VoiceSettings>) => {
    const next = { ...voiceSettings, ...patch };
    saveVoiceSettings(next);
    onVoiceSettingsChange(next);
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/voice-config");
        if (!res.ok) return;
        const data = (await res.json()) as {
          defaultVoiceId?: string;
          voices?: CloudVoiceOption[];
        };
        if (!active) return;
        const list = Array.isArray(data.voices) ? data.voices : [];
        setEnabledVoices(list);
        // If current saved voice is no longer enabled by Admin, switch to Admin default
        if (
          list.length > 0 &&
          !list.some((v) => v.id === voiceSettings.cloudVoiceId)
        ) {
          const fallbackId = data.defaultVoiceId || list[0].id;
          const next = { ...voiceSettings, cloudVoiceId: fallbackId };
          saveVoiceSettings(next);
          onVoiceSettingsChange(next);
        }
      } finally {
        if (active) setLoadingVoices(false);
      }
    })();
    return () => {
      active = false;
      audioRef.current?.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopPreview = () => {
    audioRef.current?.pause();
    audioRef.current = null;
    setPreviewingId(null);
  };

  const handlePreview = async (voiceId: string) => {
    if (previewingId === voiceId) {
      stopPreview();
      return;
    }
    stopPreview();
    setLoadingPreviewId(voiceId);
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: "This is a live preview of your Depthcasts Unpack voice.",
          voiceName: voiceId,
          speakingRate: voiceSettings.rate,
        }),
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;
      setPreviewingId(voiceId);
      audio.onended = () => {
        URL.revokeObjectURL(url);
        setPreviewingId(null);
      };
      await audio.play();
    } finally {
      setLoadingPreviewId(null);
    }
  };

  return (
    <div className="space-y-6 pb-40">
      {/* Conversational Mode Toggles */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-indigo-300">
          <MessageSquare className="h-4 w-4" />
          <span>Conversational Unpack</span>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Powered by <strong>Gemini</strong> full-transcript reasoning with the voice(s) enabled
          in the Admin Console.
        </p>

        <div className="mt-4 space-y-3">
          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-white/10 bg-black/30 p-3.5">
            <div>
              <p className="text-sm font-medium text-white">Speak AI Responses Verbally</p>
              <p className="text-xs text-slate-400">
                Automatically speak Gemini’s replies aloud when you unpack a moment.
              </p>
            </div>
            <input
              type="checkbox"
              checked={voiceSettings.autoSpeak}
              onChange={(e) => update({ autoSpeak: e.target.checked })}
              className="h-5 w-5 accent-indigo-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-white/10 bg-black/30 p-3.5">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-medium text-white">
                <Mic className="h-3.5 w-3.5 text-amber-300" />
                Hands-Free Conversational Loop
              </p>
              <p className="text-xs text-slate-400">
                Automatically reopen the microphone after the AI finishes speaking for quick
                follow-up questions.
              </p>
            </div>
            <input
              type="checkbox"
              checked={voiceSettings.conversationalMode}
              onChange={(e) => update({ conversationalMode: e.target.checked })}
              className="h-5 w-5 accent-indigo-500"
            />
          </label>
        </div>

        {/* Speaking Speed Slider */}
        <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
              <Sliders className="h-3.5 w-3.5 text-indigo-300" />
              <span>AI Speaking Rate</span>
            </div>
            <span className="font-mono text-xs font-semibold text-indigo-300">
              {voiceSettings.rate.toFixed(2)}×
            </span>
          </div>
          <input
            type="range"
            min={0.75}
            max={1.35}
            step={0.05}
            value={voiceSettings.rate}
            onChange={(e) => update({ rate: Number(e.target.value) })}
            className="mt-2.5 w-full accent-indigo-500"
          />
        </div>
      </section>

      {/* Admin-Enabled Voices Only */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-indigo-300">
            <ShieldCheck className="h-4 w-4" />
            <span>Available Voices ({enabledVoices.length})</span>
          </div>
          {loadingVoices && <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />}
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Only voices enabled in <strong>Admin → Voice Setup</strong> appear here.
        </p>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {enabledVoices.map((v) => {
            const isSelected = voiceSettings.cloudVoiceId === v.id;
            const isThisLoading = loadingPreviewId === v.id;
            const isThisPlaying = previewingId === v.id;

            return (
              <div
                key={v.id}
                className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition ${
                  isSelected
                    ? "border-indigo-400/60 bg-indigo-500/15"
                    : "border-white/10 bg-black/30 hover:border-white/20"
                }`}
              >
                <button
                  type="button"
                  onClick={() => update({ cloudVoiceId: v.id })}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5">
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-indigo-300" />}
                    <span className="truncate text-sm font-semibold text-white">{v.name}</span>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-300">
                      {v.tier}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-400">{v.style}</p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    update({ cloudVoiceId: v.id });
                    handlePreview(v.id);
                  }}
                  aria-label={`Preview ${v.name}`}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${
                    isThisPlaying
                      ? "bg-rose-500/25 text-rose-200"
                      : "bg-white/10 text-slate-200 hover:bg-indigo-500 hover:text-white"
                  }`}
                >
                  {isThisLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : isThisPlaying ? (
                    <Square className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Native Android Mockup Showcase Link */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-sky-300">
              <Smartphone className="h-4 w-4" />
              <span>Native Android App Mockup (Pixel 11 Pro XL)</span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Preview all 7 Jetpack Compose + Media3 screens in gallery or interactive phone mode.
            </p>
          </div>
          <Link
            href="/android-preview"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400"
          >
            <Smartphone className="h-3.5 w-3.5" />
            Open Mockup
          </Link>
        </div>
      </section>
    </div>
  );
}

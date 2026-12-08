"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Volume2,
  Square,
  Check,
  Sliders,
  MessageSquare,
  Mic,
  Loader2,
  Sparkles,
  AlertCircle,
  Smartphone,
} from "lucide-react";
import {
  CLOUD_TTS_VOICES,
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
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    setPreviewingId(null);
    setLoadingId(null);
  };

  useEffect(() => {
    return () => stopPreview();
  }, []);

  const update = (patch: Partial<VoiceSettings>) => {
    const next = { ...voiceSettings, ...patch };
    onVoiceSettingsChange(next);
    saveVoiceSettings(next);
  };

  const activeVoice =
    CLOUD_TTS_VOICES.find((v) => v.id === voiceSettings.cloudVoiceId) ||
    CLOUD_TTS_VOICES[0];

  async function handlePreview(targetVoiceId?: string) {
    const voiceId = targetVoiceId || voiceSettings.cloudVoiceId;
    stopPreview();
    setLoadingId(voiceId);
    setPreviewError(null);

    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: "Hold on — let's challenge that assumption. Even if they're right about the short-term trend, what happens when the incentives flip?",
          voiceName: voiceId,
          speakingRate: voiceSettings.rate,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to synthesize voice preview.");
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      blobUrlRef.current = url;

      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onplay = () => {
        setLoadingId(null);
        setPreviewingId(voiceId);
      };
      audio.onended = () => stopPreview();
      audio.onerror = () => {
        stopPreview();
        setPreviewError("Could not play synthesized audio.");
      };
      await audio.play();
    } catch (err) {
      stopPreview();
      setPreviewError(err instanceof Error ? err.message : "Preview failed.");
    }
  }

  return (
    <div className="space-y-6 pb-40">
      {/* Conversational Mode Toggles */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-indigo-300">
          <MessageSquare className="h-4 w-4" />
          <span>Conversational Unpack</span>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Powered by <strong>Google Cloud Text-to-Speech (Chirp 3: HD)</strong> neural voices for
          natural, human-sounding sparring.
        </p>

        <div className="mt-4 space-y-3">
          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-white/10 bg-black/30 p-3.5">
            <div>
              <p className="text-sm font-medium text-white">Speak AI Responses Verbally</p>
              <p className="text-xs text-slate-400">
                Automatically speak the model&apos;s response in your chosen Chirp 3 HD voice when
                you challenge a point.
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
                <Mic className="h-3.5 w-3.5 text-amber-400" />
                Hands-Free Back-and-Forth
              </p>
              <p className="text-xs text-slate-400">
                Automatically open the mic after Depthcasts finishes speaking so you can debate
                conversationally without tapping.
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
      </section>

      {/* Speaking Speed */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-indigo-300">
            <Sliders className="h-4 w-4" />
            <span>Speaking Speed</span>
          </div>

          {previewingId ? (
            <button
              type="button"
              onClick={stopPreview}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/30"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop Preview
            </button>
          ) : (
            <button
              type="button"
              disabled={Boolean(loadingId)}
              onClick={() => handlePreview()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-60"
            >
              {loadingId ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
              Preview {activeVoice.name}
            </button>
          )}
        </div>

        <div className="mt-4">
          <div className="mb-1 flex justify-between text-xs text-slate-300">
            <span>Speaking Rate</span>
            <span className="font-mono text-indigo-300">{voiceSettings.rate.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min={0.75}
            max={1.5}
            step={0.05}
            value={voiceSettings.rate}
            onChange={(e) => update({ rate: Number(e.target.value) })}
            className="w-full accent-indigo-500"
          />
        </div>

        {previewError && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{previewError}</span>
          </div>
        )}
      </section>

      {/* Google Cloud Chirp 3 HD Voice Picker */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Sparkles className="h-4 w-4 text-amber-400" />
              Choose Neural Sparring Voice (Chirp 3: HD)
            </h2>
            <p className="text-xs text-slate-400">
              Active:{" "}
              <span className="font-medium text-indigo-300">
                {activeVoice.name} ({activeVoice.accent} · {activeVoice.gender})
              </span>
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {CLOUD_TTS_VOICES.map((v) => {
            const isSelected = activeVoice.id === v.id;
            const isThisLoading = loadingId === v.id;
            const isThisPlaying = previewingId === v.id;

            return (
              <div
                key={v.id}
                className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                  isSelected
                    ? "border-indigo-400 bg-indigo-500/15"
                    : "border-white/10 bg-black/30 hover:border-white/25"
                }`}
              >
                <button
                  type="button"
                  onClick={() => update({ cloudVoiceId: v.id })}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5">
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-indigo-300" />}
                    <span className="text-sm font-semibold text-white">{v.name}</span>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-300">
                      {v.gender}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">{v.style}</p>
                  <p className="mt-0.5 text-[10px] text-indigo-300/80">
                    {v.accent} · {v.tier}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    update({ cloudVoiceId: v.id });
                    if (isThisPlaying) {
                      stopPreview();
                    } else {
                      handlePreview(v.id);
                    }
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

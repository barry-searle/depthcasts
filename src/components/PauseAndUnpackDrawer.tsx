"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  X,
  Mic,
  MicOff,
  Send,
  RotateCcw,
  Sparkles,
  Loader2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { ArgueMessage, EpisodeRecord } from "@/lib/types";
import type { EpisodeBookmark } from "@/lib/bookmark-store";
import { formatTimeMs } from "@/lib/time";
import {
  VoiceSettings,
  stripMarkdownForSpeech,
} from "@/lib/voice-settings";

interface PauseAndUnpackDrawerProps {
  isOpen: boolean;
  episode: EpisodeRecord;
  capturedTimestampMs: number;
  messages: ArgueMessage[];
  onMessagesChange: React.Dispatch<React.SetStateAction<ArgueMessage[]>>;
  voiceSettings: VoiceSettings;
  onEnsurePodcastPaused?: () => void;
  onBookmarkCreated?: (bookmark: EpisodeBookmark) => void;
  onClose: () => void;
  onResumeWithRewind: () => void;
}

const STARTER_CHIPS = [
  "Challenge this point",
  "Steelman their argument",
  "Summarize what led up to this",
];

// Minimal SpeechRecognition type declarations for cross-browser compatibility
interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      0: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function renderSimpleMarkdown(text: string): React.ReactNode {
  const lines = text.split("\n");
  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={idx} className="h-2" />;

    const formatInline = (str: string) => {
      const parts = str.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
      return parts.map((part, pIdx) => {
        if (part.startsWith("**") && part.endsWith("**")) {
          return (
            <strong key={pIdx} className="font-semibold text-white">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith("*") && part.endsWith("*")) {
          return (
            <em key={pIdx} className="italic text-slate-200">
              {part.slice(1, -1)}
            </em>
          );
        }
        if (part.startsWith("`") && part.endsWith("`")) {
          return (
            <code key={pIdx} className="rounded bg-white/10 px-1 py-0.5 font-mono text-xs text-indigo-200">
              {part.slice(1, -1)}
            </code>
          );
        }
        return part;
      });
    };

    if (trimmed.startsWith("> ")) {
      return (
        <div
          key={idx}
          className="mt-2 border-l-2 border-indigo-400/50 pl-2.5 text-xs text-slate-400"
        >
          {formatInline(trimmed.slice(2))}
        </div>
      );
    }

    if (trimmed.startsWith("- ") || /^\d+\.\s/.test(trimmed)) {
      return (
        <div key={idx} className="pl-2 text-sm leading-relaxed text-slate-200">
          {formatInline(trimmed)}
        </div>
      );
    }

    return (
      <p key={idx} className="text-sm leading-relaxed text-slate-200">
        {formatInline(line)}
      </p>
    );
  });
}

export function PauseAndUnpackDrawer({
  isOpen,
  episode,
  capturedTimestampMs,
  messages,
  onMessagesChange,
  voiceSettings,
  onEnsurePodcastPaused,
  onBookmarkCreated,
  onClose,
  onResumeWithRewind,
}: PauseAndUnpackDrawerProps) {
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [voiceHint, setVoiceHint] = useState<string | null>(null);
  const [activeModeLabel, setActiveModeLabel] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsBlobUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsGenerationRef = useRef<number>(0);
  const followUpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isStreamingRef = useRef<boolean>(false);
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;

  const stopSpeech = () => {
    // Invalidate any in-flight /api/tts request and cancel pending follow-up mic timer
    ttsGenerationRef.current += 1;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (followUpTimerRef.current) {
      clearTimeout(followUpTimerRef.current);
      followUpTimerRef.current = null;
    }
    if (ttsAudioRef.current) {
      ttsAudioRef.current.onended = null;
      ttsAudioRef.current.onerror = null;
      ttsAudioRef.current.pause();
      ttsAudioRef.current.src = "";
      ttsAudioRef.current = null;
    }
    if (ttsBlobUrlRef.current) {
      URL.revokeObjectURL(ttsBlobUrlRef.current);
      ttsBlobUrlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  const speakResponse = async (fullMarkdownText: string, autoFollowUpListen: boolean) => {
    if (muted || !voiceSettings.autoSpeak) return;

    const clean = stripMarkdownForSpeech(fullMarkdownText);
    if (!clean) return;

    stopSpeech();
    onEnsurePodcastPaused?.();
    const myGen = ttsGenerationRef.current;
    const abortController = new AbortController();
    ttsAbortRef.current = abortController;
    setIsSpeaking(true);

    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abortController.signal,
        body: JSON.stringify({
          text: clean,
          voiceName: voiceSettings.cloudVoiceId,
          speakingRate: voiceSettings.rate,
        }),
      });

      if (myGen !== ttsGenerationRef.current || !isOpenRef.current) return;

      if (!res.ok) {
        throw new Error("Cloud TTS unavailable");
      }

      const blob = await res.blob();
      if (myGen !== ttsGenerationRef.current || !isOpenRef.current) return;

      const url = URL.createObjectURL(blob);
      ttsBlobUrlRef.current = url;

      const audio = new Audio(url);
      ttsAudioRef.current = audio;
      audio.onended = () => {
        if (myGen !== ttsGenerationRef.current) return;
        stopSpeech();
        if (
          autoFollowUpListen &&
          voiceSettings.conversationalMode &&
          isOpenRef.current
        ) {
          followUpTimerRef.current = setTimeout(() => {
            followUpTimerRef.current = null;
            if (isOpenRef.current && !isStreamingRef.current) {
              toggleVoiceCapture(true);
            }
          }, 250);
        }
      };
      audio.onerror = () => {
        if (myGen === ttsGenerationRef.current) stopSpeech();
      };
      if (myGen !== ttsGenerationRef.current || !isOpenRef.current) {
        audio.pause();
        URL.revokeObjectURL(url);
        return;
      }
      onEnsurePodcastPaused?.();
      await audio.play();
    } catch {
      if (myGen === ttsGenerationRef.current) {
        stopSpeech();
      }
    }
  };

  // Find the active segment right at capturedTimestampMs
  const activeSegment =
    episode.segments.find(
      (s) => capturedTimestampMs >= s.startMs && capturedTimestampMs < s.endMs
    ) ||
    [...episode.segments].reverse().find((s) => s.startMs <= capturedTimestampMs) ||
    episode.segments[0];

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  const autoOpenedMicRef = useRef(false);
  const toggleVoiceCaptureRef = useRef<(autoSendOnFinal?: boolean) => Promise<void>>(async () => {});
  toggleVoiceCaptureRef.current = toggleVoiceCapture;

  useEffect(() => {
    if (isOpen) {
      onEnsurePodcastPaused?.();
      if (!autoOpenedMicRef.current) {
        autoOpenedMicRef.current = true;
        // Auto-open the microphone immediately when the user clicks "Unpack"
        void toggleVoiceCaptureRef.current(true);
      }
    } else {
      autoOpenedMicRef.current = false;
      stopSpeech();
      recognitionRef.current?.stop();
    }
    return () => {
      stopSpeech();
      recognitionRef.current?.stop();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    };
  }, [isOpen, onEnsurePodcastPaused]);

  if (!isOpen) return null;

  async function sendQuestion(promptText: string, fromVoice = false) {
    const trimmed = promptText.trim();
    if (!trimmed || isStreaming || isStreamingRef.current) return;

    // Stop any active speech, ensure main podcast stays paused, and stop mic capture before starting the new turn
    onEnsurePodcastPaused?.();
    stopSpeech();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      setIsListening(false);
    }

    const userMsg: ArgueMessage = {
      role: "user",
      content: trimmed,
      timestampMs: capturedTimestampMs,
    };
    const historySnapshot = [...messages];

    onMessagesChange((prev) => [
      ...prev,
      userMsg,
      { role: "assistant", content: "", timestampMs: capturedTimestampMs },
    ]);
    setInput("");
    isStreamingRef.current = true;
    setIsStreaming(true);

    let finalAssistantText = "";

    try {
      const res = await fetch("/api/unpack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          episodeId: episode.id,
          currentTimestampMs: capturedTimestampMs,
          userMessage: trimmed,
          history: historySnapshot,
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to connect to Depthcasts AI.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let assistantText = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const event of events) {
          const line = event.trim();
          if (!line.startsWith("data:")) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;

          try {
            const parsed = JSON.parse(jsonStr) as {
              delta?: string;
              mode?: string;
              model?: string;
              error?: string;
              bookmark?: EpisodeBookmark;
            };

            if (parsed.bookmark && onBookmarkCreated) {
              onBookmarkCreated(parsed.bookmark);
            }

            if (parsed.mode) {
              setActiveModeLabel(
                parsed.mode === "gemini" ? `Gemini (${parsed.model})` : "Local Demo Mode"
              );
            }

            if (parsed.error) {
              assistantText += `\n\nError: ${parsed.error}`;
            }

            if (parsed.delta) {
              assistantText += parsed.delta;
              finalAssistantText = assistantText;
              const nextText = assistantText;
              onMessagesChange((prev) => {
                const updated = [...prev];
                if (updated.length > 0 && updated[updated.length - 1].role === "assistant") {
                  updated[updated.length - 1] = {
                    ...updated[updated.length - 1],
                    content: nextText,
                  };
                }
                return updated;
              });
            }
          } catch {
            // Ignore malformed SSE fragment
          }
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong.";
      onMessagesChange((prev) => {
        const updated = [...prev];
        if (updated.length > 0 && updated[updated.length - 1].role === "assistant") {
          updated[updated.length - 1] = {
            ...updated[updated.length - 1],
            content: `Error: ${message}`,
          };
        }
        return updated;
      });
    } finally {
      isStreamingRef.current = false;
      setIsStreaming(false);
      if (finalAssistantText && isOpenRef.current) {
        speakResponse(finalAssistantText, fromVoice || voiceSettings.conversationalMode);
      }
    }
  }

  async function toggleVoiceCapture(autoSendOnFinal = true) {
    if (isListening) {
      recognitionRef.current?.stop();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      setIsListening(false);
      return;
    }

    stopSpeech();
    setVoiceHint(null);
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const recognition = new SpeechRec();
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.lang = "en-US";

        let latestTranscript = "";
        let finalized = false;

        recognition.onresult = (event) => {
          let transcript = "";
          for (let i = 0; i < event.results.length; i++) {
            transcript += event.results[i][0].transcript;
            if (event.results[i].isFinal) {
              finalized = true;
            }
          }
          latestTranscript = transcript;
          setInput(transcript);
        };
        recognition.onerror = () => {
          setIsListening(false);
          setVoiceHint("Microphone permission denied or speech unavailable.");
        };
        recognition.onend = () => {
          setIsListening(false);
          if (autoSendOnFinal && finalized && latestTranscript.trim()) {
            sendQuestion(latestTranscript, true);
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
        setIsListening(true);
        return;
      } catch {
        // Fall through to MediaRecorder fallback
      }
    }

    // Fallback to MediaRecorder if Web Speech API isn't supported
    if (navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined") {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          setIsListening(false);
          setVoiceHint("Audio clip captured (browser lacks Web Speech API — type to edit).");
        };
        mediaRecorderRef.current = recorder;
        recorder.start();
        setIsListening(true);
      } catch {
        setVoiceHint("Could not access microphone. Please check browser permissions.");
      }
    } else {
      setVoiceHint("Voice capture is not supported in this browser.");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-white/15 bg-[#10141f] shadow-2xl sm:h-[82vh] sm:rounded-3xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-white">Unpack</h2>
                <span className="rounded-md bg-indigo-500/20 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-300">
                  @{formatTimeMs(capturedTimestampMs)}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                90s local window + full transcript loaded lazily
                {activeModeLabel ? ` · ${activeModeLabel}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (isSpeaking) {
                  stopSpeech();
                } else {
                  setMuted((m) => !m);
                }
              }}
              aria-label={isSpeaking ? "Stop speaking" : muted ? "Unmute AI voice" : "Mute AI voice"}
              className={`inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium transition ${
                isSpeaking
                  ? "animate-pulse bg-emerald-500/20 text-emerald-300"
                  : muted || !voiceSettings.autoSpeak
                    ? "bg-white/5 text-slate-500 hover:text-slate-200"
                    : "bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25"
              }`}
            >
              {muted || !voiceSettings.autoSpeak ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">
                {isSpeaking ? "Speaking..." : muted ? "Muted" : "Voice On"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                stopSpeech();
                onClose();
              }}
              aria-label="Close Unpack drawer"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Captured Moment Context Pill */}
        {activeSegment && (
          <div className="border-b border-white/10 bg-white/[0.03] px-4 py-2.5 sm:px-5">
            <p className="text-[11px] font-semibold text-indigo-300">
              Just heard ({activeSegment.speaker || "Speaker"} ·{" "}
              {formatTimeMs(activeSegment.startMs)}):
            </p>
            <p className="mt-0.5 line-clamp-2 text-xs italic text-slate-300">
              &ldquo;{activeSegment.text}&rdquo;
            </p>
          </div>
        )}

        {/* Chat Messages */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <Sparkles className="h-8 w-8 text-amber-400/80" />
              <h3 className="mt-3 text-base font-semibold text-white">
                Interrogate the episode
              </h3>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-400">
                Ask a sharp question, tap a starter chip below, or use the mic to debate what was
                just said at {formatTimeMs(capturedTimestampMs)}.
              </p>

              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {STARTER_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => sendQuestion(chip)}
                    className="rounded-full border border-indigo-400/35 bg-indigo-500/15 px-3.5 py-2 text-xs font-medium text-indigo-100 transition hover:border-indigo-400 hover:bg-indigo-500/25"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg, i) => (
                <div
                  key={i}
                  className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 ${
                      msg.role === "user"
                        ? "bg-indigo-500 text-sm text-white"
                        : "border border-white/10 bg-white/[0.04] text-slate-200"
                    }`}
                  >
                    {msg.role === "user" ? (
                      <p className="text-sm leading-relaxed">{msg.content}</p>
                    ) : msg.content ? (
                      <div className="space-y-1">{renderSimpleMarkdown(msg.content)}</div>
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
                        Analyzing 90s window &amp; full transcript...
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {/* Compact starter chips even after conversation starts */}
              {!isStreaming && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {STARTER_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => sendQuestion(chip)}
                      className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-slate-300 transition hover:border-indigo-400/50 hover:text-white"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Input & Resume Bar */}
        <div className="border-t border-white/10 bg-[#0c1018] px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-5">
          {voiceHint && (
            <p className="mb-2 text-[11px] text-amber-300">{voiceHint}</p>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion(input);
            }}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              onClick={() => toggleVoiceCapture(true)}
              aria-label={isListening ? "Stop voice input" : "Tap to speak"}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition ${
                isListening
                  ? "animate-pulse border-rose-400 bg-rose-500/20 text-rose-300"
                  : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
              }`}
            >
              {isListening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isListening
                  ? "Listening... speak your counterargument"
                  : "Push back, ask for evidence, or debate..."
              }
              className="h-11 flex-1 rounded-xl border border-white/10 bg-black/40 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
            />

            <button
              type="submit"
              disabled={!input.trim() || isStreaming}
              aria-label="Send message"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-500 text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isStreaming ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              stopSpeech();
              onResumeWithRewind();
            }}
            className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 py-2.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 active:scale-[0.99]"
          >
            <RotateCcw className="h-4 w-4" />
            Resume Episode (Rewind 5s)
          </button>
        </div>
      </div>
    </div>
  );
}

"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Library,
  Radio,
  Sparkles,
  Download,
  Search,
  Activity,
  ListMusic,
  Settings,
  Image as ImageIcon,
  FileText,
  Columns2,
  Cloud,
  BookmarkCheck,
  ChevronDown,
  Compass,
  FolderHeart,
  LayoutGrid,
  User,
  SlidersHorizontal,
} from "lucide-react";
import { ArgueMessage, EpisodeRecord, TranscriptSegment } from "@/lib/types";
import type { SentimentMatch } from "@/app/api/sentiment/route";
import type { InsightHighlight } from "@/app/api/highlights/route";
import type { FollowedPodcast } from "@/lib/following-store";
import { EpisodeLoader } from "./EpisodeLoader";
import { DiscoverView } from "./DiscoverView";
import { FollowingView } from "./FollowingView";
import { PlaylistsView } from "./PlaylistsView";
import { ProfileView } from "./ProfileView";
import { SentimentView } from "./SentimentView";
import { NextUpView, QueueItem } from "./NextUpView";
import { SettingsView } from "./SettingsView";
import { TranscriptView } from "./TranscriptView";
import { AudioPlayerBar } from "./AudioPlayerBar";
import { PauseAndUnpackDrawer } from "./PauseAndUnpackDrawer";
import {
  DEFAULT_VOICE_SETTINGS,
  VoiceSettings,
  loadVoiceSettings,
} from "@/lib/voice-settings";

export type AppTab =
  | "player"
  | "following"
  | "playlists"
  | "search"
  | "next-up"
  | "profile"
  | "sentiment"
  | "library"
  | "settings";

type PlayerLayout = "split" | "artwork" | "transcript";

interface DepthcastsAppProps {
  initialEpisodes: EpisodeRecord[];
  hasGeminiKey: boolean;
  initialTab?: AppTab;
}

const SPEED_STEPS = [1, 1.25, 1.5, 1.75, 2, 2.5];
const RESUME_REWIND_MS = 5000;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function DepthcastsApp({
  initialEpisodes,
  hasGeminiKey,
  initialTab = "player",
}: DepthcastsAppProps) {
  const defaultEpisode =
    initialEpisodes.find((e) => e.segments.length > 0) || initialEpisodes[0];
  const [episodes, setEpisodes] = useState<EpisodeRecord[]>(initialEpisodes);
  const [activeEpisode, setActiveEpisode] = useState<EpisodeRecord>(defaultEpisode);
  const [activeTab, setActiveTab] = useState<AppTab>(initialTab);
  const [playerLayout, setPlayerLayout] = useState<PlayerLayout>("artwork");
  const [showPlayerQueue, setShowPlayerQueue] = useState(true);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [durationMs, setDurationMs] = useState((defaultEpisode?.durationSec || 120) * 1000);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [seekTrigger, setSeekTrigger] = useState(0);
  const [cloudLookupBanner, setCloudLookupBanner] = useState<string | null>(null);

  // Voice settings & Pause & Argue state
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(DEFAULT_VOICE_SETTINGS);
  const [isArgueOpen, setIsArgueOpen] = useState(false);
  const [capturedTimestampMs, setCapturedTimestampMs] = useState(0);
  const [chatByEpisode, setChatByEpisode] = useState<Record<string, ArgueMessage[]>>({});

  // Next Up proactive transcription queue
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const isProcessingQueueRef = useRef(false);
  const activeTranscribeAbortRef = useRef<{ episodeId: string; controller: AbortController } | null>(null);
  const cloudProgressRef = useRef<Record<string, { positionMs: number; updatedAt?: string }>>({});
  const [playedEpisodeIds, setPlayedEpisodeIds] = useState<Set<string>>(new Set());
  const [totalListeningSec, setTotalListeningSec] = useState<number>(0);
  const [cloudUnpackCount, setCloudUnpackCount] = useState<number>(0);
  const unflushedListeningSecRef = useRef<number>(0);
  const lastCloudSyncAtRef = useRef<number>(0);

  const syncPlaybackToCloud = useCallback(
    (
      payload: {
        episodeId?: string;
        positionMs?: number;
        durationMs?: number;
        playbackRate?: number;
        completed?: boolean;
        markPlayedEpisodeId?: string;
        addLibraryEpisodeId?: string;
        removeLibraryEpisodeId?: string;
        addListeningSec?: number;
        incrementUnpackCount?: boolean;
        lastEpisodeId?: string;
        nextUpOrder?: string[];
        nextUpItems?: Array<{
          id: string;
          guid?: string;
          title: string;
          podcastTitle: string;
          audioUrl: string;
          artworkUrl?: string;
          durationSec?: number;
          pubDate?: string;
        }>;
      },
      force = false
    ) => {
      const now = Date.now();
      if (!force && now - lastCloudSyncAtRef.current < 10_000) return;
      lastCloudSyncAtRef.current = now;

      const pendingSec = unflushedListeningSecRef.current;
      const mergedListeningSec = (payload.addListeningSec || 0) + pendingSec;
      if (pendingSec > 0) {
        unflushedListeningSecRef.current = 0;
      }

      const body =
        mergedListeningSec > 0
          ? { ...payload, addListeningSec: mergedListeningSec }
          : payload;

      if (body.episodeId && typeof body.positionMs === "number") {
        cloudProgressRef.current[body.episodeId] = {
          positionMs: body.positionMs,
          updatedAt: new Date(now).toISOString(),
        };
      }

      fetch("/api/playback", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).catch(() => {});
    },
    []
  );

  // Following podcasts state
  const [followedPodcasts, setFollowedPodcasts] = useState<FollowedPodcast[]>([]);
  const [isCheckingFollowed, setIsCheckingFollowed] = useState(false);
  const [lastFollowCheckSummary, setLastFollowCheckSummary] = useState<string | null>(null);

  // Changelist 1.2: Shared sentiment & highlights state
  const [sentimentByEpisode, setSentimentByEpisode] = useState<
    Record<string, { subject: string; summary: string | null; matches: SentimentMatch[] }>
  >({});
  const [highlightsByEpisode, setHighlightsByEpisode] = useState<
    Record<string, InsightHighlight[]>
  >({});
  const [transcriptViewMode, setTranscriptViewMode] = useState<"transcript" | "highlights">(
    "transcript"
  );
  const [loadingHighlights, setLoadingHighlights] = useState(false);

  const handleToggleTranscriptViewMode = useCallback(
    async (mode: "transcript" | "highlights") => {
      setTranscriptViewMode(mode);
      if (
        mode === "highlights" &&
        activeEpisode.segments.length > 0 &&
        !highlightsByEpisode[activeEpisode.id]
      ) {
        setLoadingHighlights(true);
        try {
          const res = await fetch("/api/highlights", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ episodeId: activeEpisode.id }),
          });
          const data = await res.json();
          if (res.ok && Array.isArray(data.highlights)) {
            setHighlightsByEpisode((prev) => ({
              ...prev,
              [activeEpisode.id]: data.highlights as InsightHighlight[],
            }));
          }
        } catch {
          // ignore
        } finally {
          setLoadingHighlights(false);
        }
      }
    },
    [activeEpisode.id, activeEpisode.segments.length, highlightsByEpisode]
  );

  // PWA install prompt
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastSavedSecRef = useRef<number>(-1);
  const pendingSeekMsRef = useRef<number | null>(null);
  const episodesRef = useRef(episodes);
  episodesRef.current = episodes;

  // Load persisted playback speed, layout, and voice settings on mount
  useEffect(() => {
    try {
      const savedSpeed = Number(localStorage.getItem("intellicast:speed"));
      if (SPEED_STEPS.includes(savedSpeed)) {
        setPlaybackRate(savedSpeed);
      }
      const savedLayout = localStorage.getItem("depthcasts:player-layout-v2") as PlayerLayout | null;
      if (savedLayout === "split" || savedLayout === "artwork" || savedLayout === "transcript") {
        setPlayerLayout(savedLayout);
      }
    } catch {
      // ignore storage errors
    }
    setVoiceSettings(loadVoiceSettings());
  }, []);

  const updatePlayerLayout = (next: PlayerLayout) => {
    setPlayerLayout(next);
    try {
      localStorage.setItem("depthcasts:player-layout-v2", next);
    } catch {
      // ignore
    }
  };

  // Capture PWA beforeinstallprompt event
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const [advancedMenuOpen, setAdvancedMenuOpen] = useState(false);

  const buildNextUpSyncPayload = useCallback((items: QueueItem[]) => {
    const byId = new Map(episodesRef.current.map((e) => [e.id, e]));
    const nextUpOrder = items.map((q) => q.episodeId);
    const nextUpItems = items
      .map((q) => byId.get(q.episodeId))
      .filter((e): e is EpisodeRecord => Boolean(e))
      .map((e) => ({
        id: e.id,
        guid: e.guid,
        title: e.title,
        podcastTitle: e.podcastTitle,
        audioUrl: e.audioUrl,
        artworkUrl: e.artworkUrl,
        durationSec: e.durationSec,
        pubDate: e.pubDate,
      }));
    return { nextUpOrder, nextUpItems };
  }, []);

  // Hydrate per-user cross-device playback position & Next Up order from Firestore
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/playback");
        if (!res.ok) return;
        const data = (await res.json()) as {
          state?: {
            lastEpisodeId?: string;
            nextUpOrder?: string[];
            playedEpisodeIds?: string[];
            totalListeningSec?: number;
            unpackCount?: number;
            nextUpItems?: Array<{
              id: string;
              guid?: string;
              title: string;
              podcastTitle: string;
              audioUrl: string;
              artworkUrl?: string;
              durationSec?: number;
              pubDate?: string;
            }>;
            progressByEpisode?: Record<string, { positionMs: number; updatedAt?: string }>;
          };
        };
        if (cancelled || !data.state) return;

        const prog = data.state.progressByEpisode || {};
        cloudProgressRef.current = prog;
        if (Array.isArray(data.state.playedEpisodeIds)) {
          setPlayedEpisodeIds(new Set(data.state.playedEpisodeIds));
        }
        if (typeof data.state.totalListeningSec === "number") {
          setTotalListeningSec(data.state.totalListeningSec);
        }
        if (typeof data.state.unpackCount === "number") {
          setCloudUnpackCount(data.state.unpackCount);
        }

        // Hydrate any queued episode stubs from Firestore so cross-device queues never lose items
        const stubById = new Map((data.state.nextUpItems || []).map((s) => [s.id, s]));
        const eps = episodesRef.current;
        const byId = new Map(eps.map((e) => [e.id, e]));
        const newlyAddedStubs: EpisodeRecord[] = [];

        if (Array.isArray(data.state.nextUpOrder) && data.state.nextUpOrder.length > 0) {
          const restoredQueue: QueueItem[] = [];
          for (const id of data.state.nextUpOrder) {
            let ep = byId.get(id);
            if (!ep) {
              const stub = stubById.get(id);
              if (stub && stub.audioUrl) {
                const createdEp: EpisodeRecord = {
                  id: stub.id,
                  guid: stub.guid || stub.audioUrl,
                  title: stub.title,
                  podcastTitle: stub.podcastTitle,
                  audioUrl: stub.audioUrl,
                  artworkUrl: stub.artworkUrl,
                  durationSec: stub.durationSec,
                  pubDate: stub.pubDate,
                  transcriptStatus: "whisper_required",
                  segments: [],
                  ingestedAt: new Date().toISOString(),
                };
                ep = createdEp;
                byId.set(createdEp.id, createdEp);
                newlyAddedStubs.push(createdEp);
              }
            }
            if (!ep) continue;
            const hasSegs = ep.segments.length > 0;
            restoredQueue.push({
              episodeId: ep.id,
              status: hasSegs ? "ready" : "queued",
              progressPct: hasSegs ? 100 : 0,
              statusMessage: hasSegs ? "Ready" : "Queued",
            });
          }
          if (newlyAddedStubs.length > 0) {
            setEpisodes((prev) => {
              const existingIds = new Set(prev.map((e) => e.id));
              return [...prev, ...newlyAddedStubs.filter((s) => !existingIds.has(s.id))];
            });
          }
          if (restoredQueue.length > 0) {
            setQueue((prev) => (prev.length === 0 ? restoredQueue : prev));
          }
        }

        // Restore last played episode & resume timestamp across devices
        const lastId = data.state.lastEpisodeId;
        const lastEp = lastId ? episodesRef.current.find((e) => e.id === lastId) : undefined;
        if (lastEp && lastEp.id !== activeEpisode.id) {
          const savedMs = prog[lastEp.id]?.positionMs || 0;
          if (savedMs > 0) {
            pendingSeekMsRef.current = savedMs;
          }
          setActiveEpisode(lastEp);
        } else if (activeEpisode && prog[activeEpisode.id]?.positionMs) {
          const cloudMs = prog[activeEpisode.id].positionMs;
          const audio = audioRef.current;
          if (audio && audio.paused && audio.currentTime < 2 && cloudMs > 2000) {
            audio.currentTime = cloudMs / 1000;
            setCurrentTimeMs(cloudMs);
            setSeekTrigger((n) => n + 1);
          }
        }
      } catch {
        // ignore offline/unauthenticated error
      }
    })();

    const onPageHide = () => {
      const audio = audioRef.current;
      if (!audio || !activeEpisode) return;
      const ms = Math.round(audio.currentTime * 1000);
      const pendingSec = unflushedListeningSecRef.current;
      if (ms <= 0 && pendingSec <= 0) return;
      unflushedListeningSecRef.current = 0;
      try {
        navigator.sendBeacon(
          "/api/playback",
          new Blob(
            [
              JSON.stringify({
                episodeId: activeEpisode.id,
                lastEpisodeId: activeEpisode.id,
                positionMs: ms,
                durationMs: Math.round((audio.duration || 0) * 1000),
                playbackRate: audio.playbackRate,
                ...(pendingSec > 0 ? { addListeningSec: pendingSec } : {}),
              }),
            ],
            { type: "application/json" }
          )
        );
      } catch {
        // ignore
      }
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      cancelled = true;
      window.removeEventListener("pagehide", onPageHide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Restore saved playback position whenever activeEpisode changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !activeEpisode) return;

    let restoredMs = 0;
    if (typeof pendingSeekMsRef.current === "number") {
      restoredMs = pendingSeekMsRef.current;
      pendingSeekMsRef.current = null;
    } else {
      const cloudMs = cloudProgressRef.current[activeEpisode.id]?.positionMs;
      if (typeof cloudMs === "number" && cloudMs > 0) {
        restoredMs = cloudMs;
      } else {
        try {
          const saved = Number(localStorage.getItem(`intellicast:pos:${activeEpisode.id}`));
          if (Number.isFinite(saved) && saved > 0) {
            restoredMs = saved;
          }
        } catch {
          // ignore
        }
      }
    }

    setCurrentTimeMs(restoredMs);
    setDurationMs((activeEpisode.durationSec || 120) * 1000);
    setIsPlaying(false);
    lastSavedSecRef.current = -1;

    audio.src = activeEpisode.audioUrl;
    audio.playbackRate = playbackRate;
    audio.load();

    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDurationMs(Math.round(audio.duration * 1000));
      }
      if (restoredMs > 0) {
        audio.currentTime = restoredMs / 1000;
        setSeekTrigger((n) => n + 1);
      }
    };

    audio.addEventListener("loadedmetadata", onLoadedMetadata);
    return () => audio.removeEventListener("loadedmetadata", onLoadedMetadata);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEpisode.id]);

  // Keep HTML5 audio playbackRate synced
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
    try {
      localStorage.setItem("intellicast:speed", String(playbackRate));
    } catch {
      // ignore
    }
  }, [playbackRate]);

  const isSameEpisodeClient = useCallback(
    (
      a: { id?: string; guid?: string; podcastTitle?: string; title?: string },
      b: { id?: string; guid?: string; podcastTitle?: string; title?: string }
    ) => {
      if (a.id && b.id && a.id === b.id) return true;
      if (a.guid && b.guid && a.guid.trim().toLowerCase() === b.guid.trim().toLowerCase()) {
        return true;
      }
      const norm = (s?: string) => (s || "").trim().toLowerCase().replace(/\s+/g, " ");
      if (a.podcastTitle && a.title && b.podcastTitle && b.title) {
        return `${norm(a.podcastTitle)}::${norm(a.title)}` === `${norm(b.podcastTitle)}::${norm(b.title)}`;
      }
      return false;
    },
    []
  );

  const upsertEpisodeInState = useCallback(
    (incoming: EpisodeRecord): EpisodeRecord => {
      let canonical = incoming;
      setEpisodes((prev) => {
        const idx = prev.findIndex((e) => isSameEpisodeClient(e, incoming));
        if (idx === -1) {
          return [incoming, ...prev];
        }
        const existing = prev[idx];
        const useIncomingSegments =
          incoming.segments.length >= existing.segments.length && incoming.segments.length > 0;
        const merged: EpisodeRecord = {
          ...existing,
          ...incoming,
          id: existing.id,
          segments: useIncomingSegments ? incoming.segments : existing.segments,
          transcriptStatus:
            (useIncomingSegments ? incoming.segments : existing.segments).length > 0
              ? "ready"
              : incoming.transcriptStatus,
          gcsTranscriptUri: incoming.gcsTranscriptUri || existing.gcsTranscriptUri,
          titleHash: incoming.titleHash || existing.titleHash,
        };
        canonical = merged;
        const copy = [...prev];
        copy[idx] = merged;
        return copy;
      });
      setActiveEpisode((curr) => (isSameEpisodeClient(curr, canonical) ? canonical : curr));
      return canonical;
    },
    [isSameEpisodeClient]
  );

  const updateEpisodeInState = upsertEpisodeInState;

  // Automatically check Firestore + GCS by SHA-256(podcastTitle + episodeTitle)
  // whenever an episode without segments is selected
  useEffect(() => {
    if (!activeEpisode || activeEpisode.segments.length > 0) {
      setCloudLookupBanner(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/episodes/lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            episodeId: activeEpisode.id,
            guid: activeEpisode.guid,
            podcastTitle: activeEpisode.podcastTitle,
            title: activeEpisode.title,
            audioUrl: activeEpisode.audioUrl,
            artworkUrl: activeEpisode.artworkUrl,
            description: activeEpisode.description,
            pubDate: activeEpisode.pubDate,
            durationSec: activeEpisode.durationSec,
          }),
        });
        const data = await res.json();
        if (!cancelled && res.ok && data.found && data.episode) {
          updateEpisodeInState(data.episode as EpisodeRecord);
          setCloudLookupBanner("Loaded transcript from Firestore + GCS cache (no transcription needed).");
        }
      } catch {
        // Ignore lookup error
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeEpisode.id, activeEpisode.segments.length, activeEpisode.podcastTitle, activeEpisode.title, activeEpisode.guid, activeEpisode.audioUrl, activeEpisode.artworkUrl, activeEpisode.description, activeEpisode.pubDate, activeEpisode.durationSec, updateEpisodeInState]);

  // Proactive background transcription worker for Next Up queue
  useEffect(() => {
    const nextPending = queue.find((q) => q.status === "queued");
    if (!nextPending || isProcessingQueueRef.current) return;

    const targetEpisode = episodesRef.current.find((e) => e.id === nextPending.episodeId);
    if (!targetEpisode) return;

    if (targetEpisode.segments.length > 0) {
      setQueue((prev) =>
        prev.map((q) =>
          q.episodeId === nextPending.episodeId
            ? { ...q, status: "ready", progressPct: 100, statusMessage: "Ready" }
            : q
        )
      );
      return;
    }

    isProcessingQueueRef.current = true;
    setQueue((prev) =>
      prev.map((q) =>
        q.episodeId === nextPending.episodeId
          ? {
              ...q,
              status: "transcribing",
              progressPct: 5,
              statusMessage: "Checking Firestore & GCS cache...",
            }
          : q
      )
    );

    (async () => {
      const MAX_AUTO_RETRIES = 3;
      const attemptDelaysMs = [3000, 8000, 15000];
      let attempt = 0;

      const controller = new AbortController();
      activeTranscribeAbortRef.current = { episodeId: targetEpisode.id, controller };

      try {
        while (true) {
          if (controller.signal.aborted) break;
          try {
            const res = await fetch("/api/episodes/transcribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                episodeId: targetEpisode.id,
                episode: {
                  id: targetEpisode.id,
                  guid: targetEpisode.guid,
                  title: targetEpisode.title,
                  podcastTitle: targetEpisode.podcastTitle,
                  description: targetEpisode.description,
                  pubDate: targetEpisode.pubDate,
                  durationSec: targetEpisode.durationSec,
                  artworkUrl: targetEpisode.artworkUrl,
                  audioUrl: targetEpisode.audioUrl,
                },
              }),
              signal: controller.signal,
            });

            if (!res.ok || !res.body) {
              const errData = await res.json().catch(() => ({}));
              throw new Error(errData.error || `HTTP ${res.status} transcription error.`);
            }

            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let buffer = "";
            let totalDurationSec = targetEpisode.durationSec || 0;
            let segCount = 0;
            let completed = false;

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
                    setQueue((prev) =>
                      prev.map((q) =>
                        q.episodeId === targetEpisode.id
                          ? { ...q, statusMessage: evt.message! }
                          : q
                      )
                    );
                  } else if (evt.event === "meta" && evt.durationSec) {
                    totalDurationSec = evt.durationSec;
                  } else if (evt.event === "segment" && evt.segment) {
                    segCount++;
                    if (evt.durationSec) totalDurationSec = evt.durationSec;
                    const pct =
                      totalDurationSec > 0
                        ? Math.min(
                            99,
                            Math.round((evt.segment.endMs / 1000 / totalDurationSec) * 100)
                          )
                        : Math.min(95, segCount);
                    setQueue((prev) =>
                      prev.map((q) =>
                        q.episodeId === targetEpisode.id
                          ? {
                              ...q,
                              progressPct: pct,
                              statusMessage: `Transcribing (${pct}% · ${segCount} segments)`,
                            }
                          : q
                      )
                    );
                  } else if (evt.event === "done" && evt.episode) {
                    completed = true;
                    updateEpisodeInState(evt.episode);
                    setQueue((prev) =>
                      prev.map((q) =>
                        q.episodeId === targetEpisode.id
                          ? { ...q, status: "ready", progressPct: 100, statusMessage: "Ready" }
                          : q
                      )
                    );
                  } else if (evt.event === "error") {
                    throw new Error(evt.error || "Transcription failed.");
                  }
                } catch (parseErr) {
                  if (
                    parseErr instanceof Error &&
                    parseErr.message !== "Unexpected end of JSON input"
                  ) {
                    throw parseErr;
                  }
                }
              }
            }

            if (!completed) {
              throw new Error("Network stream ended unexpectedly before completion.");
            }
            break;
          } catch (attemptErr) {
            if (controller.signal.aborted) {
              break;
            }
            const msg =
              attemptErr instanceof Error ? attemptErr.message : "Network error";
            const isRetryableNetwork =
              /network|failed to fetch|load failed|aborted|reset|unexpectedly|502|503|504/i.test(
                msg
              );

            if (isRetryableNetwork && attempt < MAX_AUTO_RETRIES) {
              const delayMs = attemptDelaysMs[attempt] || 10000;
              attempt += 1;
              setQueue((prev) =>
                prev.map((q) =>
                  q.episodeId === targetEpisode.id
                    ? {
                        ...q,
                        status: "transcribing",
                        retryCount: attempt,
                        statusMessage: `Network error — retrying in ${Math.round(
                          delayMs / 1000
                        )}s (attempt ${attempt}/${MAX_AUTO_RETRIES})...`,
                      }
                    : q
                )
              );
              await new Promise((r) => setTimeout(r, delayMs));
              continue;
            }
            throw attemptErr;
          }
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          const message = err instanceof Error ? err.message : "Transcription failed.";
          setQueue((prev) =>
            prev.map((q) =>
              q.episodeId === targetEpisode.id
                ? { ...q, status: "error", error: message, statusMessage: message }
                : q
            )
          );
        }
      } finally {
        if (activeTranscribeAbortRef.current?.episodeId === targetEpisode.id) {
          activeTranscribeAbortRef.current = null;
        }
        isProcessingQueueRef.current = false;
      }
    })();
  }, [queue, updateEpisodeInState]);

  const isEpisodeInQueue = useCallback(
    (candidate: {
      id?: string;
      guid?: string;
      audioUrl?: string;
      podcastTitle?: string;
      title?: string;
    }) => {
      const norm = (s?: string) => (s || "").trim().toLowerCase().replace(/\s+/g, " ");
      const candKey =
        candidate.podcastTitle && candidate.title
          ? `${norm(candidate.podcastTitle)}::${norm(candidate.title)}`
          : "";

      return queue.some((q) => {
        if (candidate.id && q.episodeId === candidate.id) return true;
        const ep = episodes.find((e) => e.id === q.episodeId);
        if (!ep) return false;
        if (candidate.guid && ep.guid === candidate.guid) return true;
        if (candidate.audioUrl && ep.audioUrl === candidate.audioUrl) return true;
        if (candKey && `${norm(ep.podcastTitle)}::${norm(ep.title)}` === candKey) return true;
        return false;
      });
    },
    [queue, episodes]
  );

  const handleAddToQueue = useCallback(
    (ep: EpisodeRecord) => {
      const existing = episodesRef.current.find((e) => isSameEpisodeClient(e, ep));
      const canonical = upsertEpisodeInState(ep);
      const targetId = existing?.id || canonical.id;
      const hasSegments = (existing?.segments.length || 0) > 0 || ep.segments.length > 0;

      setQueue((prev) => {
        if (prev.some((q) => q.episodeId === targetId)) return prev;
        if (!hasSegments) {
          fetch("/api/episodes/queue", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              episodeId: targetId,
              podcastTitle: canonical.podcastTitle,
              episodeTitle: canonical.title,
              durationSec: canonical.durationSec || 0,
            }),
          }).catch(() => {});
        }
        const nextQueue: QueueItem[] = [
          ...prev,
          {
            episodeId: targetId,
            status: hasSegments ? "ready" : "queued",
            progressPct: hasSegments ? 100 : 0,
            statusMessage: hasSegments ? "Ready" : "Queued",
          },
        ];
        syncPlaybackToCloud(
          {
            addLibraryEpisodeId: targetId,
            ...buildNextUpSyncPayload(nextQueue),
          },
          true
        );
        return nextQueue;
      });
    },
    [buildNextUpSyncPayload, isSameEpisodeClient, syncPlaybackToCloud, upsertEpisodeInState]
  );

  const handleRemoveFromQueue = useCallback((episodeId: string) => {
    if (activeTranscribeAbortRef.current?.episodeId === episodeId) {
      activeTranscribeAbortRef.current.controller.abort();
      activeTranscribeAbortRef.current = null;
      isProcessingQueueRef.current = false;
    }
    fetch(`/api/episodes/queue?episodeId=${encodeURIComponent(episodeId)}`, {
      method: "DELETE",
    }).catch(() => {});
    setQueue((prev) => {
      const next = prev.filter((q) => q.episodeId !== episodeId);
      syncPlaybackToCloud(buildNextUpSyncPayload(next), true);
      return next;
    });
  }, [buildNextUpSyncPayload, syncPlaybackToCloud]);

  const handleClearQueue = useCallback(() => {
    if (activeTranscribeAbortRef.current) {
      activeTranscribeAbortRef.current.controller.abort();
      activeTranscribeAbortRef.current = null;
      isProcessingQueueRef.current = false;
    }
    setQueue([]);
    syncPlaybackToCloud({ nextUpOrder: [], nextUpItems: [] }, true);
  }, [syncPlaybackToCloud]);

  const handleReorderQueue = useCallback((fromIndex: number, toIndex: number) => {
    setQueue((prev) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex >= prev.length ||
        fromIndex === toIndex
      ) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      syncPlaybackToCloud(buildNextUpSyncPayload(next), true);
      return next;
    });
  }, [buildNextUpSyncPayload, syncPlaybackToCloud]);

  const handleMarkAsPlayed = useCallback(() => {
    const epId = activeEpisode.id;
    const finalDur = durationMs || Math.round((activeEpisode.durationSec || 0) * 1000);

    if (audioRef.current) {
      audioRef.current.pause();
    }
    setIsPlaying(false);

    setPlayedEpisodeIds((prev) => {
      const next = new Set(prev);
      next.add(epId);
      return next;
    });

    const currentIdx = queue.findIndex((q) => q.episodeId === epId);
    const remainingQueue = queue.filter((q) => q.episodeId !== epId);
    const nextItem =
      currentIdx >= 0
        ? remainingQueue[currentIdx] || remainingQueue[0]
        : remainingQueue[0];

    setQueue(remainingQueue);
    const queueSync = buildNextUpSyncPayload(remainingQueue);

    const nextEp = nextItem
      ? episodesRef.current.find((e) => e.id === nextItem.episodeId)
      : undefined;

    syncPlaybackToCloud(
      {
        episodeId: epId,
        positionMs: finalDur,
        durationMs: finalDur,
        completed: true,
        markPlayedEpisodeId: epId,
        lastEpisodeId: nextEp?.id || epId,
        ...queueSync,
      },
      true
    );

    if (nextEp) {
      setActiveEpisode(nextEp);
      setCurrentTimeMs(0);
    }
  }, [activeEpisode.durationSec, activeEpisode.id, buildNextUpSyncPayload, durationMs, queue, syncPlaybackToCloud]);

  const handleEpisodeEnded = useCallback(() => {
    setIsPlaying(false);
    if (queue.length === 0) return;

    const currentIdx = queue.findIndex((q) => q.episodeId === activeEpisode.id);
    const nextItem =
      currentIdx >= 0
        ? queue[currentIdx + 1]
        : queue[0];
    if (!nextItem) return;

    const nextEp = episodesRef.current.find((e) => e.id === nextItem.episodeId);
    if (!nextEp) return;

    setActiveEpisode(nextEp);
    setCurrentTimeMs(0);
    setTimeout(() => {
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = 0;
        audio.play().catch(() => {});
      }
    }, 150);
  }, [activeEpisode.id, queue]);

  const handleDeleteFromLibrary = useCallback(
    async (episodeId: string) => {
      handleRemoveFromQueue(episodeId);
      try {
        await fetch(`/api/episodes?id=${encodeURIComponent(episodeId)}`, {
          method: "DELETE",
        });
      } catch {
        // ignore network error
      }
      setEpisodes((prev) => {
        const remaining = prev.filter((e) => e.id !== episodeId);
        if (activeEpisode.id === episodeId && remaining.length > 0) {
          setActiveEpisode(remaining[0]);
        }
        return remaining;
      });
    },
    [activeEpisode.id, handleRemoveFromQueue]
  );

  const handleRetryQueueItem = useCallback((episodeId: string) => {
    setQueue((prev) =>
      prev.map((q) =>
        q.episodeId === episodeId
          ? {
              ...q,
              status: "queued",
              progressPct: 0,
              error: undefined,
              retryCount: 0,
              statusMessage: "Retrying...",
            }
          : q
      )
    );
  }, []);

  // Load followed podcasts on mount
  useEffect(() => {
    fetch("/api/following")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.podcasts) setFollowedPodcasts(data.podcasts as FollowedPodcast[]);
      })
      .catch(() => {});
  }, []);

  const handleFollowPodcast = useCallback(
    async (params: {
      feedUrl: string;
      podcastTitle?: string;
      author?: string;
      artworkUrl?: string;
      queueLatestNow?: boolean;
    }) => {
      const res = await fetch("/api/following", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to follow podcast.");
      }
      if (data.podcast) {
        setFollowedPodcasts((prev) =>
          prev.some((p) => p.id === data.podcast.id) ? prev : [data.podcast, ...prev]
        );
      }
      if (data.queuedEpisode) {
        handleAddToQueue(data.queuedEpisode as EpisodeRecord);
      }
    },
    [handleAddToQueue]
  );

  const handleToggleAutoTranscribe = useCallback(async (id: string, nextValue: boolean) => {
    const res = await fetch("/api/following", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, autoTranscribe: nextValue }),
    });
    const data = await res.json();
    if (res.ok && data.podcast) {
      setFollowedPodcasts((prev) =>
        prev.map((p) => (p.id === id ? (data.podcast as FollowedPodcast) : p))
      );
    }
  }, []);

  const handleUnfollowPodcast = useCallback(async (id: string) => {
    const res = await fetch(`/api/following?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setFollowedPodcasts((prev) => prev.filter((p) => p.id !== id));
    }
  }, []);

  const handleCheckForNewEpisodes = useCallback(
    async (id?: string, queueLatestIfNoneNew = false): Promise<EpisodeRecord[]> => {
      if (!id) setIsCheckingFollowed(true);
      try {
        const res = await fetch("/api/following/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, queueLatestIfNoneNew }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to check followed feeds.");
        }
        if (Array.isArray(data.podcasts)) {
          setFollowedPodcasts(data.podcasts as FollowedPodcast[]);
        }
        const added = (data.newEpisodes || []) as EpisodeRecord[];
        for (const ep of added) {
          handleAddToQueue(ep);
        }
        if (!id) {
          setLastFollowCheckSummary(
            added.length > 0
              ? `Found ${added.length} new episode${added.length > 1 ? "s" : ""} — added to Next Up for automatic transcription!`
              : `Checked ${data.checkedCount || 0} followed show${data.checkedCount === 1 ? "" : "s"} — all caught up.`
          );
        }
        return added;
      } finally {
        if (!id) setIsCheckingFollowed(false);
      }
    },
    [handleAddToQueue]
  );

  // Automatic 5-minute background polling for newly published episodes on followed podcasts
  useEffect(() => {
    if (followedPodcasts.length === 0) return;
    const timer = setInterval(() => {
      handleCheckForNewEpisodes().catch(() => {});
    }, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [followedPodcasts.length, handleCheckForNewEpisodes]);

  const seekToMs = useCallback(
    (ms: number) => {
      const audio = audioRef.current;
      const clampedMs = Math.max(0, ms);
      setCurrentTimeMs(clampedMs);
      if (audio) {
        const maxSec =
          Number.isFinite(audio.duration) && audio.duration > 0
            ? audio.duration
            : clampedMs / 1000;
        audio.currentTime = Math.min(clampedMs / 1000, maxSec);
      }
      setSeekTrigger((n) => n + 1);
      try {
        localStorage.setItem(`intellicast:pos:${activeEpisode.id}`, String(Math.round(clampedMs)));
      } catch {
        // ignore
      }
    },
    [activeEpisode.id]
  );

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, []);

  const skipSeconds = useCallback(
    (deltaSec: number) => {
      const audio = audioRef.current;
      const baseMs = audio ? audio.currentTime * 1000 : currentTimeMs;
      const maxMs = audio && Number.isFinite(audio.duration) ? audio.duration * 1000 : durationMs;
      const nextMs = Math.max(0, Math.min(maxMs, baseMs + deltaSec * 1000));
      seekToMs(nextMs);
    },
    [currentTimeMs, durationMs, seekToMs]
  );

  const cycleSpeed = useCallback(() => {
    setPlaybackRate((prev) => {
      const idx = SPEED_STEPS.indexOf(prev);
      return SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
    });
  }, []);

  const handlePauseAndArgue = useCallback(
    (overrideMs?: number) => {
      const audio = audioRef.current;
      if (audio && !audio.paused) {
        audio.pause();
      }
      setIsPlaying(false);
      const exactMs =
        typeof overrideMs === "number"
          ? overrideMs
          : audio
            ? Math.round(audio.currentTime * 1000)
            : currentTimeMs;
      setCapturedTimestampMs(exactMs);
      setIsArgueOpen(true);
    },
    [currentTimeMs]
  );

  const handleResumeWithRewind = useCallback(async () => {
    const rewindTargetMs = Math.max(0, capturedTimestampMs - RESUME_REWIND_MS);
    setIsArgueOpen(false);
    seekToMs(rewindTargetMs);
    const audio = audioRef.current;
    if (audio) {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  }, [capturedTimestampMs, seekToMs]);

  // Wire up the browser Media Session API for lock screen & car Bluetooth steering-wheel controls
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;

    navigator.mediaSession.metadata = new MediaMetadata({
      title: activeEpisode.title,
      artist: activeEpisode.podcastTitle,
      album: "Depthcasts",
      artwork: [
        {
          src: activeEpisode.artworkUrl || "/icons/icon-512.png",
          sizes: "512x512",
          type: activeEpisode.artworkUrl?.endsWith(".jpg") ? "image/jpeg" : "image/png",
        },
      ],
    });

    const safeSetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Some browsers do not support every action
      }
    };

    safeSetHandler("play", () => {
      audioRef.current?.play().then(() => setIsPlaying(true)).catch(() => {});
    });
    safeSetHandler("pause", () => {
      audioRef.current?.pause();
      setIsPlaying(false);
    });
    safeSetHandler("seekbackward", (details) => {
      skipSeconds(-(details.seekOffset || 15));
    });
    safeSetHandler("seekforward", (details) => {
      skipSeconds(details.seekOffset || 15);
    });
    safeSetHandler("previoustrack", () => skipSeconds(-15));
    safeSetHandler("nexttrack", () => skipSeconds(15));
    safeSetHandler("seekto", (details) => {
      if (typeof details.seekTime === "number") {
        seekToMs(details.seekTime * 1000);
      }
    });

    return () => {
      safeSetHandler("play", null);
      safeSetHandler("pause", null);
      safeSetHandler("seekbackward", null);
      safeSetHandler("seekforward", null);
      safeSetHandler("previoustrack", null);
      safeSetHandler("nexttrack", null);
      safeSetHandler("seekto", null);
    };
  }, [activeEpisode, skipSeconds, seekToMs]);

  // Sync playback state & position with Media Session API
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";

    if (
      typeof navigator.mediaSession.setPositionState === "function" &&
      durationMs > 0
    ) {
      try {
        navigator.mediaSession.setPositionState({
          duration: durationMs / 1000,
          playbackRate,
          position: Math.min(currentTimeMs / 1000, durationMs / 1000),
        });
      } catch {
        // Ignore transient invalid state
      }
    }
  }, [isPlaying, currentTimeMs, durationMs, playbackRate]);

  const handleSelectEpisode = (ep: EpisodeRecord, targetSeekMs?: number) => {
    const existing = episodesRef.current.find((e) => isSameEpisodeClient(e, ep));
    const canonical = upsertEpisodeInState(ep);
    const selected = existing ? { ...existing, ...canonical, id: existing.id } : canonical;

    if (isSameEpisodeClient(selected, activeEpisode) && typeof targetSeekMs === "number") {
      seekToMs(targetSeekMs);
    } else if (typeof targetSeekMs === "number") {
      pendingSeekMsRef.current = targetSeekMs;
      try {
        localStorage.setItem(`intellicast:pos:${selected.id}`, String(Math.round(targetSeekMs)));
      } catch {
        // ignore
      }
    }
    setActiveEpisode(selected);
    setActiveTab("player");
    syncPlaybackToCloud(
      {
        addLibraryEpisodeId: selected.id,
        lastEpisodeId: selected.id,
      },
      true
    );
  };

  const currentEpisodeMessages = chatByEpisode[activeEpisode.id] || [];
  const setCurrentEpisodeMessages: React.Dispatch<React.SetStateAction<ArgueMessage[]>> = (
    updater
  ) => {
    setChatByEpisode((prev) => {
      const current = prev[activeEpisode.id] || [];
      const next = typeof updater === "function" ? updater(current) : updater;
      const prevUserCount = current.filter((m) => m.role === "user").length;
      const nextUserCount = next.filter((m) => m.role === "user").length;
      if (nextUserCount > prevUserCount) {
        setCloudUnpackCount((c) => c + (nextUserCount - prevUserCount));
        syncPlaybackToCloud({ incrementUnpackCount: true }, true);
      }
      return { ...prev, [activeEpisode.id]: next };
    });
  };

  const navItems: Array<{ id: AppTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: "player", label: "Now Playing", icon: <Radio className="h-4 w-4" /> },
    {
      id: "following",
      label: "Podcasts",
      icon: <LayoutGrid className="h-4 w-4" />,
      badge: followedPodcasts.length > 0 ? followedPodcasts.length : undefined,
    },
    { id: "playlists", label: "Playlists & Downloaded", icon: <FolderHeart className="h-4 w-4" /> },
    { id: "search", label: "Discover", icon: <Compass className="h-4 w-4" /> },
    {
      id: "next-up",
      label: "Up Next",
      icon: <ListMusic className="h-4 w-4" />,
      badge: queue.length > 0 ? queue.length : undefined,
    },
    { id: "profile", label: "Profile & Analytics", icon: <User className="h-4 w-4" /> },
  ];

  const advancedNavItems: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: "sentiment", label: "Sentiment Analysis", icon: <Activity className="h-3.5 w-3.5" /> },
    { id: "library", label: "Feeds & Samples", icon: <Library className="h-3.5 w-3.5" /> },
    { id: "settings", label: "Voice & Settings", icon: <Settings className="h-3.5 w-3.5" /> },
  ];
  const isAdvancedActive =
    activeTab === "sentiment" || activeTab === "library" || activeTab === "settings";
  const totalUnpackTurns = Object.values(chatByEpisode).reduce(
    (acc, list) => acc + list.filter((m) => m.role === "user").length,
    0
  );

  return (
    <div className="min-h-screen bg-[#090b10] text-slate-100">
      {/* Native HTML5 Audio Element */}
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={(e) => {
          const sec = e.currentTarget.currentTime;
          const ms = Math.round(sec * 1000);
          setCurrentTimeMs(ms);
          const wholeSec = Math.floor(sec);
          if (wholeSec !== lastSavedSecRef.current) {
            const deltaSec =
              lastSavedSecRef.current >= 0 ? wholeSec - lastSavedSecRef.current : 0;
            lastSavedSecRef.current = wholeSec;
            if (!e.currentTarget.paused && deltaSec > 0 && deltaSec <= 5) {
              unflushedListeningSecRef.current += deltaSec;
              setTotalListeningSec((prev) => prev + deltaSec);
            }
            try {
              localStorage.setItem(`intellicast:pos:${activeEpisode.id}`, String(ms));
            } catch {
              // ignore
            }
            syncPlaybackToCloud({
              episodeId: activeEpisode.id,
              lastEpisodeId: activeEpisode.id,
              positionMs: ms,
              durationMs: Math.round((e.currentTarget.duration || 0) * 1000),
              playbackRate,
            });
          }
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={(e) => {
          setIsPlaying(false);
          const ms = Math.round(e.currentTarget.currentTime * 1000);
          syncPlaybackToCloud(
            {
              episodeId: activeEpisode.id,
              lastEpisodeId: activeEpisode.id,
              positionMs: ms,
              durationMs: Math.round((e.currentTarget.duration || 0) * 1000),
              playbackRate,
            },
            true
          );
        }}
        onEnded={handleEpisodeEnded}
      />

      {/* Top Sticky Header */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#090b10]/90 backdrop-blur-xl">
        <div className="mx-auto max-w-5xl px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icons/icon-192.png"
                alt="Depthcasts"
                className="h-9 w-9 rounded-xl object-cover shadow-lg shadow-indigo-500/25 ring-1 ring-white/15"
              />
              <div>
                <h1 className="text-base font-bold tracking-tight text-white">Depthcasts</h1>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Sparkles className="h-3 w-3 text-amber-400" />
                  <span>{hasGeminiKey ? "Gemini Live" : "Local Demo Mode"}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {installPrompt && (
                <button
                  type="button"
                  onClick={async () => {
                    await installPrompt.prompt();
                    setInstallPrompt(null);
                  }}
                  className="hidden items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-200 transition hover:bg-indigo-500/25 lg:inline-flex"
                >
                  <Download className="h-3.5 w-3.5" />
                  Install
                </button>
              )}

              <nav className="relative flex items-center gap-1 rounded-2xl border border-white/10 bg-white/5 p-1">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    aria-label={item.label}
                    onClick={() => {
                      setActiveTab(item.id);
                      setAdvancedMenuOpen(false);
                    }}
                    className={`relative flex h-9 w-9 items-center justify-center rounded-xl transition ${
                      activeTab === item.id
                        ? "bg-indigo-500 text-white shadow-md shadow-indigo-500/30"
                        : "text-slate-400 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {item.icon}
                    {item.badge !== undefined && (
                      <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-400 px-1 text-[9px] font-bold text-slate-950">
                        {item.badge}
                      </span>
                    )}
                  </button>
                ))}

                {/* Advanced square icon dropdown: Sentiment, Feeds & Samples, Voice & Settings */}
                <div className="relative">
                  <button
                    type="button"
                    title="Advanced (Sentiment, Feeds, Voice)"
                    aria-label="Advanced"
                    onClick={() => setAdvancedMenuOpen((o) => !o)}
                    className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                      isAdvancedActive || advancedMenuOpen
                        ? "bg-indigo-500 text-white shadow-md shadow-indigo-500/30"
                        : "text-slate-400 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                  </button>

                  {advancedMenuOpen && (
                    <div className="absolute right-0 z-40 mt-2 w-48 rounded-2xl border border-white/15 bg-[#121622] p-1.5 shadow-2xl">
                      {advancedNavItems.map((adv) => (
                        <button
                          key={adv.id}
                          type="button"
                          onClick={() => {
                            setActiveTab(adv.id);
                            setAdvancedMenuOpen(false);
                          }}
                          className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${
                            activeTab === adv.id
                              ? "bg-indigo-500/25 text-white"
                              : "text-slate-300 hover:bg-white/10 hover:text-white"
                          }`}
                        >
                          {adv.icon}
                          <span>{adv.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </nav>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl px-4 pt-5">
        {activeTab === "search" ? (
          <DiscoverView
            onSelectEpisode={handleSelectEpisode}
            onAddToQueue={handleAddToQueue}
            isEpisodeInQueue={isEpisodeInQueue}
            followedFeedUrls={new Set(followedPodcasts.map((p) => p.feedUrl.toLowerCase()))}
            onFollowPodcast={handleFollowPodcast}
          />
        ) : activeTab === "following" ? (
          <FollowingView
            followedPodcasts={followedPodcasts}
            isCheckingAll={isCheckingFollowed}
            lastCheckSummary={lastFollowCheckSummary}
            onFollowByUrl={handleFollowPodcast}
            onToggleAutoTranscribe={handleToggleAutoTranscribe}
            onUnfollow={handleUnfollowPodcast}
            onCheckForNewEpisodes={handleCheckForNewEpisodes}
            onOpenNextUp={() => setActiveTab("next-up")}
          />
        ) : activeTab === "playlists" ? (
          <PlaylistsView
            episodes={episodes}
            onPlayEpisode={(ep) => handleSelectEpisode(ep)}
            onAddToQueue={handleAddToQueue}
          />
        ) : activeTab === "profile" ? (
          <ProfileView
            followedCount={followedPodcasts.length}
            episodes={episodes}
            queueCount={queue.length}
            playedCount={playedEpisodeIds.size}
            totalListeningSec={totalListeningSec}
            unpackTurnCount={Math.max(cloudUnpackCount, totalUnpackTurns)}
            onOpenAdvancedTab={(tab) => setActiveTab(tab)}
          />
        ) : activeTab === "next-up" ? (
          <NextUpView
            episodes={episodes}
            activeEpisode={activeEpisode}
            isPlaying={isPlaying}
            currentTimeMs={currentTimeMs}
            durationMs={durationMs}
            onTogglePlay={togglePlay}
            onOpenPlayer={() => setActiveTab("player")}
            queue={queue}
            onAddToQueue={handleAddToQueue}
            onRemoveFromQueue={handleRemoveFromQueue}
            onReorderQueue={handleReorderQueue}
            onDeleteFromLibrary={handleDeleteFromLibrary}
            onClearQueue={handleClearQueue}
            onRetryQueueItem={handleRetryQueueItem}
            onPlayEpisode={(ep) => handleSelectEpisode(ep)}
            onOpenSentimentForEpisode={(ep) => {
              setActiveEpisode(ep);
              setActiveTab("sentiment");
            }}
          />
        ) : activeTab === "sentiment" ? (
          <SentimentView
            episodes={episodes}
            activeEpisode={activeEpisode}
            savedSentiment={sentimentByEpisode}
            onSentimentComputed={(epId, data) =>
              setSentimentByEpisode((prev) => ({ ...prev, [epId]: data }))
            }
            onSelectEpisodeAndSeek={(ep, ms) => handleSelectEpisode(ep, ms)}
          />
        ) : activeTab === "settings" ? (
          <SettingsView
            voiceSettings={voiceSettings}
            onVoiceSettingsChange={setVoiceSettings}
          />
        ) : activeTab === "library" ? (
          <EpisodeLoader
            sampleEpisodes={episodes.filter((e) => e.isSample)}
            activeEpisodeId={activeEpisode.id}
            onSelectEpisode={handleSelectEpisode}
            onAddToQueue={handleAddToQueue}
            isEpisodeInQueue={isEpisodeInQueue}
          />
        ) : (
          <div className="space-y-5">
            {/* Player Layout Switcher Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {cloudLookupBanner && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-200">
                    <Cloud className="h-3.5 w-3.5" />
                    {cloudLookupBanner}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPlayerQueue((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      showPlayerQueue
                        ? "border-indigo-400/50 bg-indigo-500/20 text-indigo-100"
                        : "border-white/10 bg-white/5 text-slate-300 hover:text-white"
                    }`}
                  >
                    <ListMusic className="h-3.5 w-3.5" />
                    Up Next ({Math.min(10, queue.length)})
                  </button>
                )}

                {activeEpisode.segments.length > 0 && (
                  <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
                    <button
                      type="button"
                      onClick={() => handleToggleTranscriptViewMode("transcript")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        transcriptViewMode === "transcript"
                          ? "bg-indigo-500 text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Transcript
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (playerLayout === "artwork") {
                          updatePlayerLayout("split");
                        }
                        handleToggleTranscriptViewMode("highlights");
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        transcriptViewMode === "highlights"
                          ? "bg-sky-500 text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Show Highlights
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
                  {(
                    [
                      { id: "split", label: "Split", icon: <Columns2 className="h-3.5 w-3.5" /> },
                      { id: "artwork", label: "Artwork", icon: <ImageIcon className="h-3.5 w-3.5" /> },
                      { id: "transcript", label: "Transcript", icon: <FileText className="h-3.5 w-3.5" /> },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => updatePlayerLayout(mode.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        playerLayout === mode.id
                          ? "bg-white/15 text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {mode.icon}
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Top 10 Up Next Quick-Play Drawer on Player Page */}
            {showPlayerQueue && queue.length > 0 && (
              <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ListMusic className="h-4 w-4 text-indigo-400" />
                    <h3 className="text-xs font-semibold tracking-wider text-slate-200 uppercase">
                      Up Next — Top {Math.min(10, queue.length)} in Queue
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("next-up")}
                    className="text-[11px] font-medium text-indigo-300 hover:text-indigo-200"
                  >
                    Manage queue →
                  </button>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  {queue.slice(0, 10).map((item, idx) => {
                    const ep = episodes.find((e) => e.id === item.episodeId);
                    if (!ep) return null;
                    const isCurrent = isSameEpisodeClient(ep, activeEpisode);
                    const isReady = item.status === "ready" || ep.segments.length > 0;

                    return (
                      <button
                        key={item.episodeId}
                        type="button"
                        onClick={() => handleSelectEpisode(ep)}
                        className={`flex items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                          isCurrent
                            ? "border-indigo-400/70 bg-indigo-500/20"
                            : "border-white/10 bg-black/35 hover:border-indigo-400/40 hover:bg-white/[0.06]"
                        }`}
                      >
                        <span className="w-4 shrink-0 text-center font-mono text-[10px] text-slate-500">
                          {idx + 1}
                        </span>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={ep.artworkUrl || "/icons/icon-192.png"}
                          alt={ep.podcastTitle}
                          className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-white/10"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-white">{ep.title}</p>
                          <p className="truncate text-[10px] text-slate-400">
                            {ep.podcastTitle} ·{" "}
                            <span
                              className={
                                isReady
                                  ? "text-emerald-300"
                                  : item.status === "transcribing"
                                    ? "text-indigo-300"
                                    : item.status === "error"
                                      ? "text-rose-300"
                                      : "text-amber-300"
                              }
                            >
                              {isReady
                                ? "Transcript Ready"
                                : item.status === "transcribing"
                                  ? `Transcribing ${item.progressPct}%`
                                  : item.status === "error"
                                    ? "Error"
                                    : "Queued"}
                            </span>
                          </p>
                        </div>
                        <span className="shrink-0 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-semibold text-indigo-200">
                          {isCurrent ? "Playing" : "Play"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {playerLayout === "artwork" ? (
              /* Full Artwork Hero Layout */
              <section className="flex flex-col items-center rounded-3xl border border-white/10 bg-gradient-to-b from-indigo-500/10 via-white/[0.03] to-transparent px-6 py-8 pb-40 text-center">
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeEpisode.artworkUrl || "/icons/icon-512.png"}
                    alt={activeEpisode.podcastTitle}
                    className={`h-64 w-64 rounded-3xl object-cover shadow-2xl shadow-indigo-950/70 transition-transform duration-500 sm:h-72 sm:w-72 ${
                      isPlaying ? "scale-[1.02] ring-2 ring-indigo-400/50" : "scale-100"
                    }`}
                  />
                  {isPlaying && (
                    <span className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full bg-black/75 px-3 py-1 text-[11px] font-semibold text-emerald-300 backdrop-blur">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                      Playing
                    </span>
                  )}
                </div>

                <span className="mt-6 text-xs font-semibold tracking-wider text-indigo-300 uppercase">
                  {activeEpisode.podcastTitle}
                </span>
                <h2 className="mt-1.5 max-w-xl text-xl font-bold text-white sm:text-2xl">
                  {activeEpisode.title}
                </h2>
                {activeEpisode.description && (
                  <p className="mt-2 max-w-lg text-xs leading-relaxed text-slate-400 sm:text-sm">
                    {activeEpisode.description}
                  </p>
                )}

                <div className="mt-6 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => updatePlayerLayout("transcript")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/10"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Show Transcript
                  </button>
                  {activeEpisode.segments.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("sentiment")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-4 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
                    >
                      <Activity className="h-3.5 w-3.5" />
                      Analyze Sentiment
                    </button>
                  )}
                </div>
              </section>
            ) : (
              /* Split or Transcript-Focused Layout */
              <div
                className={
                  playerLayout === "split"
                    ? "grid gap-6 lg:grid-cols-[260px_1fr] lg:items-start"
                    : "space-y-5"
                }
              >
                {playerLayout === "split" ? (
                  /* Left sticky artwork & episode metadata card */
                  <aside className="rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.05] to-indigo-500/[0.06] p-4 lg:sticky lg:top-20">
                    <div className="flex items-center gap-4 lg:flex-col lg:items-start">
                      <div className="relative shrink-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={activeEpisode.artworkUrl || "/icons/icon-512.png"}
                          alt={activeEpisode.podcastTitle}
                          className={`h-24 w-24 rounded-2xl object-cover shadow-lg lg:h-56 lg:w-56 ${
                            isPlaying ? "ring-2 ring-indigo-400/50" : ""
                          }`}
                        />
                        {isPlaying && (
                          <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 backdrop-blur">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                            Playing
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="text-[11px] font-semibold tracking-wider text-indigo-300 uppercase">
                          {activeEpisode.podcastTitle}
                        </span>
                        <h2 className="mt-1 text-base font-bold text-white lg:text-lg">
                          {activeEpisode.title}
                        </h2>
                        {activeEpisode.description && (
                          <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-slate-300 lg:line-clamp-5">
                            {activeEpisode.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-3">
                      <button
                        type="button"
                        onClick={() => setActiveTab("library")}
                        className="text-xs font-medium text-slate-400 hover:text-white"
                      >
                        Switch episode →
                      </button>
                      {activeEpisode.segments.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab("sentiment")}
                          className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-indigo-300 hover:text-indigo-200"
                        >
                          <Activity className="h-3.5 w-3.5" />
                          Sentiment
                        </button>
                      )}
                    </div>
                  </aside>
                ) : (
                  /* Compact banner for Transcript-focused layout */
                  <section className="flex items-center gap-3.5 rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.05] to-indigo-500/[0.06] p-3.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activeEpisode.artworkUrl || "/icons/icon-512.png"}
                      alt={activeEpisode.podcastTitle}
                      className="h-14 w-14 shrink-0 rounded-xl object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="text-[11px] font-semibold tracking-wider text-indigo-300 uppercase">
                        {activeEpisode.podcastTitle}
                      </span>
                      <h2 className="truncate text-base font-bold text-white sm:text-lg">
                        {activeEpisode.title}
                      </h2>
                    </div>
                  </section>
                )}

                {/* Synced Timestamped Transcript / Highlights */}
                <TranscriptView
                  episode={activeEpisode}
                  currentTimeMs={currentTimeMs}
                  seekTrigger={seekTrigger}
                  viewMode={transcriptViewMode}
                  sentimentData={sentimentByEpisode[activeEpisode.id]}
                  insightHighlights={highlightsByEpisode[activeEpisode.id] || []}
                  loadingHighlights={loadingHighlights}
                  onToggleViewMode={handleToggleTranscriptViewMode}
                  onSeekToMs={seekToMs}
                  onPauseAndArgueAtMs={(ms) => handlePauseAndArgue(ms)}
                  onEpisodeUpdated={updateEpisodeInState}
                />
              </div>
            )}
          </div>
        )}
      </main>

      {/* Persistent Audio Player Bar */}
      <AudioPlayerBar
        episode={activeEpisode}
        isPlaying={isPlaying}
        currentTimeMs={currentTimeMs}
        durationMs={durationMs}
        playbackRate={playbackRate}
        onTogglePlay={togglePlay}
        onSkipSeconds={skipSeconds}
        onSeekToMs={seekToMs}
        onCycleSpeed={cycleSpeed}
        onMarkAsPlayed={handleMarkAsPlayed}
        isPlayed={playedEpisodeIds.has(activeEpisode.id)}
        onPauseAndArgue={() => handlePauseAndArgue()}
      />

      {/* Unpack AI Drawer (with conversational TTS voice) */}
      <PauseAndUnpackDrawer
        isOpen={isArgueOpen}
        episode={activeEpisode}
        capturedTimestampMs={capturedTimestampMs}
        messages={currentEpisodeMessages}
        onMessagesChange={setCurrentEpisodeMessages}
        voiceSettings={voiceSettings}
        onClose={() => setIsArgueOpen(false)}
        onResumeWithRewind={handleResumeWithRewind}
      />
    </div>
  );
}

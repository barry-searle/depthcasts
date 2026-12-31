"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  Cast,
  Eye,
  LocateFixed,
  Loader2,
  Bookmark,
  Maximize2,
} from "lucide-react";
import { ArgueMessage, EpisodeRecord, TranscriptSegment } from "@/lib/types";
import type { EpisodeBookmark } from "@/lib/bookmark-store";
import type { SentimentMatch } from "@/app/api/sentiment/route";
import type { InsightHighlight } from "@/app/api/highlights/route";
import type { FollowedPodcast } from "@/lib/following-store";
import { formatDurationSec, formatTimeMs } from "@/lib/time";
import { sortQueueByPubDate } from "@/lib/rss-utils";
import { useCast } from "@/lib/use-cast";
import {
  loadTranscriptAutoScroll,
  saveTranscriptAutoScroll,
} from "@/lib/transcript-prefs";
import { EpisodeLoader } from "./EpisodeLoader";
import { DiscoverView } from "./DiscoverView";
import { FollowingView } from "./FollowingView";
import { PodcastDetailView, SelectedPodcastTarget } from "./PodcastDetailView";
import { PlaylistsView } from "./PlaylistsView";
import { ProfileView } from "./ProfileView";
import { SentimentView } from "./SentimentView";
import { ListenedEpisodeEntry, NextUpView, QueueItem } from "./NextUpView";
import { SettingsView } from "./SettingsView";
import { TranscriptView } from "./TranscriptView";
import { AudioPlayerBar, SleepTimerSelection } from "./AudioPlayerBar";
import { PauseAndUnpackDrawer } from "./PauseAndUnpackDrawer";
import { ListeningSummaryModal } from "./ListeningSummaryModal";
import { FormattedShowNotes, ShowNotesModal } from "./ShowNotesModal";
import { UpNextDrawer } from "./UpNextDrawer";
import { IconTooltipButton } from "./IconTooltipButton";
import {
  OfflineStorageSummary,
  clearUnpinnedOfflineCache,
  evictCompletedEpisodeIfUnpinned,
  getOfflineStorageSummary,
  requestPersistentStorage,
  setEpisodeKeepOffline,
  syncUpNextOfflineCache,
} from "@/lib/offline-cache";
import {
  DEFAULT_VOICE_SETTINGS,
  VoiceSettings,
  loadVoiceSettings,
} from "@/lib/voice-settings";

export type AppTab =
  | "player"
  | "following"
  | "podcast"
  | "playlists"
  | "search"
  | "next-up"
  | "profile"
  | "sentiment"
  | "library"
  | "settings";

type PlayerLayout = "artwork" | "transcript" | "highlights" | "split";

interface DepthcastsAppProps {
  initialEpisodes: EpisodeRecord[];
  hasGeminiKey: boolean;
  initialTab?: AppTab;
}

const SPEED_STEPS = [1, 1.25, 1.5, 1.75, 2, 2.5];
const RESUME_REWIND_MS = 5000;

function getLocalDateKey(d = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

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
  const [selectedPodcast, setSelectedPodcast] = useState<SelectedPodcastTarget | null>(null);
  const [showNotesOpen, setShowNotesOpen] = useState(false);
  const [showNotesModalOpen, setShowNotesModalOpen] = useState(false);
  const [loadingFullShowNotes, setLoadingFullShowNotes] = useState(false);
  const showNotesFetchedIdsRef = useRef<Set<string>>(new Set());
  const [upNextDrawerOpen, setUpNextDrawerOpen] = useState(false);
  const [sleepTimerMode, setSleepTimerMode] = useState<"off" | "countdown" | "end_of_episode">("off");
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState<number>(0);
  const sleepTimerModeRef = useRef(sleepTimerMode);
  sleepTimerModeRef.current = sleepTimerMode;
  const [offlineSummary, setOfflineSummary] = useState<OfflineStorageSummary | null>(null);
  const [playerLayout, setPlayerLayout] = useState<PlayerLayout>("artwork");
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [transcriptAutoScroll, setTranscriptAutoScroll] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [durationMs, setDurationMs] = useState((defaultEpisode?.durationSec || 120) * 1000);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [seekTrigger, setSeekTrigger] = useState(0);
  const [cloudLookupBanner, setCloudLookupBanner] = useState<string | null>(null);

  // Voice settings & Pause & Unpack state
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(DEFAULT_VOICE_SETTINGS);
  const [isArgueOpen, setIsArgueOpen] = useState(false);
  const isArgueOpenRef = useRef(isArgueOpen);
  isArgueOpenRef.current = isArgueOpen;
  const [capturedTimestampMs, setCapturedTimestampMs] = useState(0);
  const [chatByEpisode, setChatByEpisode] = useState<Record<string, ArgueMessage[]>>({});

  // Next Up proactive transcription queue
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const isProcessingQueueRef = useRef(false);
  const activeTranscribeAbortRef = useRef<{ episodeId: string; controller: AbortController } | null>(null);
  const cloudProgressRef = useRef<
    Record<
      string,
      {
        positionMs: number;
        listenedSec?: number;
        firstListenedAt?: string;
        lastListenedAt?: string;
        completed?: boolean;
        updatedAt?: string;
      }
    >
  >({});
  const [episodeProgressMap, setEpisodeProgressMap] = useState<
    Record<
      string,
      {
        positionMs: number;
        listenedSec?: number;
        lastListenedAt?: string;
        completed?: boolean;
        updatedAt?: string;
      }
    >
  >({});
  const [playedEpisodeIds, setPlayedEpisodeIds] = useState<Set<string>>(new Set());
  const [bookmarksByEpisode, setBookmarksByEpisode] = useState<Record<string, EpisodeBookmark[]>>(
    {}
  );
  const [bookmarkToast, setBookmarkToast] = useState<string | null>(null);
  const [summaryEpisode, setSummaryEpisode] = useState<EpisodeRecord | null>(null);
  const [totalListeningSec, setTotalListeningSec] = useState<number>(0);
  const [cloudUnpackCount, setCloudUnpackCount] = useState<number>(0);
  const unflushedListeningSecRef = useRef<number>(0);
  const lastCloudSyncAtRef = useRef<number>(0);
  const activeEpisodeRef = useRef<EpisodeRecord>(activeEpisode);
  activeEpisodeRef.current = activeEpisode;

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
        sessionDate?: string;
        sessionEnded?: boolean;
        podcastTitle?: string;
        episodeTitle?: string;
        incrementUnpackCount?: boolean;
        transcriptAutoScroll?: boolean;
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

      const activeEp = activeEpisodeRef.current;
      const metadataFields =
        payload.episodeId && payload.episodeId === activeEp?.id
          ? {
              podcastTitle: payload.podcastTitle || activeEp.podcastTitle,
              episodeTitle: payload.episodeTitle || activeEp.title,
            }
          : {};

      const body = {
        ...payload,
        ...metadataFields,
        sessionDate: payload.sessionDate || getLocalDateKey(),
        ...(mergedListeningSec > 0 ? { addListeningSec: mergedListeningSec } : {}),
      };

      if (body.episodeId && typeof body.positionMs === "number") {
        const prevProg = cloudProgressRef.current[body.episodeId];
        const nextProg = {
          ...prevProg,
          positionMs: body.positionMs,
          listenedSec: (prevProg?.listenedSec || 0) + mergedListeningSec,
          lastListenedAt: new Date(now).toISOString(),
          ...(body.completed ? { completed: true } : {}),
          updatedAt: new Date(now).toISOString(),
        };
        cloudProgressRef.current[body.episodeId] = nextProg;
        setEpisodeProgressMap((prev) => ({ ...prev, [body.episodeId!]: nextProg }));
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
  const autoPlayOnLoadRef = useRef<boolean>(false);
  const episodesRef = useRef(episodes);
  episodesRef.current = episodes;

  // Load persisted playback speed, layout, and voice settings on mount
  useEffect(() => {
    try {
      const savedSpeed = Number(localStorage.getItem("intellicast:speed"));
      if (SPEED_STEPS.includes(savedSpeed)) {
        setPlaybackRate(savedSpeed);
      }
      const savedLayout = localStorage.getItem("depthcasts:player-view-v3") as PlayerLayout | null;
      if (
        savedLayout === "artwork" ||
        savedLayout === "transcript" ||
        savedLayout === "highlights" ||
        savedLayout === "split"
      ) {
        setPlayerLayout(savedLayout);
        if (savedLayout === "highlights") {
          setTranscriptViewMode("highlights");
        }
      }
      setTranscriptAutoScroll(loadTranscriptAutoScroll());
    } catch {
      // ignore storage errors
    }
    setVoiceSettings(loadVoiceSettings());
  }, []);

  const toggleTranscriptAutoScroll = useCallback(() => {
    setTranscriptAutoScroll((prev) => {
      const next = !prev;
      saveTranscriptAutoScroll(next);
      syncPlaybackToCloud({ transcriptAutoScroll: next }, true);
      return next;
    });
  }, [syncPlaybackToCloud]);

  const updatePlayerLayout = (next: PlayerLayout) => {
    setPlayerLayout(next);
    setViewMenuOpen(false);
    if (next === "highlights") {
      handleToggleTranscriptViewMode("highlights");
    } else if (next === "transcript" || next === "split") {
      setTranscriptViewMode("transcript");
    }
    try {
      localStorage.setItem("depthcasts:player-view-v3", next);
    } catch {
      // ignore
    }
  };

  const pauseLocalAudio = useCallback(() => {
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    setIsPlaying(false);
  }, []);

  const {
    isCasting,
    hasCastTargets,
    castDeviceName,
    castBanner,
    requestCast,
    pauseCast,
    stopCasting,
  } = useCast({
    audioRef,
    activeEpisode,
    currentTimeMs,
    isPlaying,
    onPauseLocalAudio: pauseLocalAudio,
  });

  const ensurePodcastPaused = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
    }
    pauseCast();
    setIsPlaying(false);
  }, [pauseCast]);

  // When switching episodes while already in Highlights view, fetch highlights for the new episode
  useEffect(() => {
    if (
      playerLayout === "highlights" &&
      activeEpisode.segments.length > 0 &&
      !highlightsByEpisode[activeEpisode.id]
    ) {
      handleToggleTranscriptViewMode("highlights");
    }
  }, [activeEpisode.id, activeEpisode.segments.length, handleToggleTranscriptViewMode, highlightsByEpisode, playerLayout]);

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
            transcriptAutoScroll?: boolean;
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
            progressByEpisode?: Record<
              string,
              {
                positionMs: number;
                listenedSec?: number;
                firstListenedAt?: string;
                lastListenedAt?: string;
                completed?: boolean;
                updatedAt?: string;
              }
            >;
          };
        };
        if (cancelled || !data.state) return;

        const prog = data.state.progressByEpisode || {};
        cloudProgressRef.current = prog;
        setEpisodeProgressMap(prog);
        if (Array.isArray(data.state.playedEpisodeIds)) {
          setPlayedEpisodeIds(new Set(data.state.playedEpisodeIds));
        }
        if (typeof data.state.totalListeningSec === "number") {
          setTotalListeningSec(data.state.totalListeningSec);
        }
        if (typeof data.state.unpackCount === "number") {
          setCloudUnpackCount(data.state.unpackCount);
        }
        if (typeof data.state.transcriptAutoScroll === "boolean") {
          setTranscriptAutoScroll(data.state.transcriptAutoScroll);
          saveTranscriptAutoScroll(data.state.transcriptAutoScroll);
        }

        // Hydrate any queued episode stubs from Firestore so cross-device queues never lose items
        const stubById = new Map((data.state.nextUpItems || []).map((s) => [s.id, s]));
        const eps = episodesRef.current;
        const byId = new Map(eps.map((e) => [e.id, e]));
        const newlyAddedStubs: EpisodeRecord[] = [];

        const restoredPlayedIds = new Set(
          Array.isArray(data.state.playedEpisodeIds) ? data.state.playedEpisodeIds : []
        );

        if (Array.isArray(data.state.nextUpOrder) && data.state.nextUpOrder.length > 0) {
          const restoredQueue: QueueItem[] = [];
          for (const id of data.state.nextUpOrder) {
            if (restoredPlayedIds.has(id)) continue;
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
      const ep = activeEpisodeRef.current;
      if (!audio || !ep) return;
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
                episodeId: ep.id,
                podcastTitle: ep.podcastTitle,
                episodeTitle: ep.title,
                lastEpisodeId: ep.id,
                positionMs: ms,
                durationMs: Math.round((audio.duration || 0) * 1000),
                playbackRate: audio.playbackRate,
                sessionDate: getLocalDateKey(),
                sessionEnded: true,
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

    const shouldAutoPlay = autoPlayOnLoadRef.current;
    autoPlayOnLoadRef.current = false;

    setCurrentTimeMs(restoredMs);
    setDurationMs((activeEpisode.durationSec || 120) * 1000);
    setIsPlaying(false);
    lastSavedSecRef.current = -1;

    audio.src = activeEpisode.audioUrl;
    audio.playbackRate = playbackRate;
    audio.load();

    let startedAutoPlay = false;
    const tryAutoPlay = () => {
      if (!shouldAutoPlay || startedAutoPlay || isArgueOpenRef.current) return;
      startedAutoPlay = true;
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          startedAutoPlay = false;
        });
    };

    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDurationMs(Math.round(audio.duration * 1000));
      }
      if (restoredMs > 0) {
        audio.currentTime = restoredMs / 1000;
        setSeekTrigger((n) => n + 1);
      }
      tryAutoPlay();
    };

    const onCanPlay = () => {
      tryAutoPlay();
    };

    audio.addEventListener("loadedmetadata", onLoadedMetadata);
    audio.addEventListener("canplay", onCanPlay);
    if (shouldAutoPlay) {
      tryAutoPlay();
    }
    return () => {
      audio.removeEventListener("loadedmetadata", onLoadedMetadata);
      audio.removeEventListener("canplay", onCanPlay);
    };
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

  const ensureFullShowNotes = useCallback(
    async (episode: EpisodeRecord) => {
      if (!episode || episode.isSample) return;
      if (showNotesFetchedIdsRef.current.has(episode.id)) return;
      showNotesFetchedIdsRef.current.add(episode.id);
      setLoadingFullShowNotes(true);
      try {
        const norm = (s?: string) => (s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        const targetPodcastNorm = norm(episode.podcastTitle);
        const matchedPodcast = followedPodcasts.find(
          (p) => norm(p.podcastTitle) === targetPodcastNorm
        );

        const res = await fetch("/api/episodes/show-notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            episodeId: episode.id,
            podcastTitle: episode.podcastTitle,
            title: episode.title,
            guid: episode.guid,
            audioUrl: episode.audioUrl,
            feedUrl: matchedPodcast?.feedUrl,
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          found?: boolean;
          description?: string;
          pubDate?: string;
          durationSec?: number;
        };
        if (
          data.found &&
          data.description &&
          data.description.length > (episode.description?.length || 0)
        ) {
          const latest =
            episodesRef.current.find((e) => e.id === episode.id) || episode;
          updateEpisodeInState({
            ...latest,
            description: data.description,
            pubDate: latest.pubDate || data.pubDate,
            durationSec: latest.durationSec || data.durationSec,
          });
        }
      } catch {
        // Ignore network error; existing description remains visible
      } finally {
        setLoadingFullShowNotes(false);
      }
    },
    [followedPodcasts, updateEpisodeInState]
  );

  const openShowNotesPopup = useCallback(() => {
    setShowNotesModalOpen(true);
    void ensureFullShowNotes(activeEpisode);
  }, [activeEpisode, ensureFullShowNotes]);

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
    (ep: EpisodeRecord, position: "next" | "last" = "last") => {
      const existing = episodesRef.current.find((e) => isSameEpisodeClient(e, ep));
      const canonical = upsertEpisodeInState(ep);
      const targetId = existing?.id || canonical.id;
      const hasSegments = (existing?.segments.length || 0) > 0 || ep.segments.length > 0;

      setQueue((prev) => {
        const existingIdx = prev.findIndex((q) => q.episodeId === targetId);
        if (existingIdx >= 0) {
          const item = prev[existingIdx];
          const without = prev.filter((_, i) => i !== existingIdx);
          const reordered = position === "next" ? [item, ...without] : [...without, item];
          syncPlaybackToCloud(buildNextUpSyncPayload(reordered), true);
          return reordered;
        }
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
        const newItem: QueueItem = {
          episodeId: targetId,
          status: hasSegments ? "ready" : "queued",
          progressPct: hasSegments ? 100 : 0,
          statusMessage: hasSegments ? "Ready" : "Queued",
        };
        const nextQueue: QueueItem[] =
          position === "next" ? [newItem, ...prev] : [...prev, newItem];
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

  const handleSortQueueByDate = useCallback(
    (direction: "newest" | "oldest") => {
      setQueue((prev) => {
        if (prev.length < 2) return prev;
        const byId = new Map(episodesRef.current.map((e) => [e.id, e]));
        const sorted = sortQueueByPubDate(
          prev,
          (item) => byId.get(item.episodeId)?.pubDate,
          direction
        );
        syncPlaybackToCloud(buildNextUpSyncPayload(sorted), true);
        return sorted;
      });
    },
    [buildNextUpSyncPayload, syncPlaybackToCloud]
  );

  const handleMarkAsPlayed = useCallback(() => {
    const epId = activeEpisode.id;
    const audio = audioRef.current;
    const finalDur =
      (audio && Number.isFinite(audio.duration) && audio.duration > 0
        ? Math.round(audio.duration * 1000)
        : durationMs) || Math.round((activeEpisode.durationSec || 0) * 1000);
    const wasPlaying = Boolean((audio && !audio.paused) || isPlaying);

    // Finish playback immediately (both local audio and any active Cast session)
    ensurePodcastPaused();
    try {
      localStorage.removeItem(`intellicast:pos:${epId}`);
    } catch {
      // ignore
    }

    setPlayedEpisodeIds((prev) => {
      const next = new Set(prev);
      next.add(epId);
      return next;
    });

    const matchesActive = (queueEpId: string) => {
      if (queueEpId === epId) return true;
      const queuedEp = episodesRef.current.find((e) => e.id === queueEpId);
      return queuedEp ? isSameEpisodeClient(queuedEp, activeEpisode) : false;
    };

    const currentIdx = queue.findIndex((q) => matchesActive(q.episodeId));
    const remainingQueue = queue.filter((q) => !matchesActive(q.episodeId));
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
        sessionEnded: true,
        markPlayedEpisodeId: epId,
        lastEpisodeId: nextEp?.id || epId,
        ...queueSync,
      },
      true
    );

    // Auto-evict unpinned completed episode from offline cache
    void evictCompletedEpisodeIfUnpinned(epId).then(() =>
      getOfflineStorageSummary().then(setOfflineSummary).catch(() => {})
    );

    if (nextEp) {
      autoPlayOnLoadRef.current = wasPlaying;
      setActiveEpisode(nextEp);
      setCurrentTimeMs(0);
    } else {
      // No next episode in Up Next: mark finished immediately at end position
      if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
        try {
          audio.currentTime = audio.duration;
        } catch {
          // ignore
        }
      }
      setCurrentTimeMs(finalDur);
    }
  }, [
    activeEpisode,
    buildNextUpSyncPayload,
    durationMs,
    ensurePodcastPaused,
    isPlaying,
    isSameEpisodeClient,
    queue,
    syncPlaybackToCloud,
  ]);

  const handleEpisodeEnded = useCallback(() => {
    setIsPlaying(false);
    const epId = activeEpisode.id;
    const audio = audioRef.current;
    const finalDur =
      (audio && Number.isFinite(audio.duration) && audio.duration > 0
        ? Math.round(audio.duration * 1000)
        : durationMs) || Math.round((activeEpisode.durationSec || 0) * 1000);

    // Mark completed & automatically remove from Up Next queue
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
        sessionEnded: true,
        markPlayedEpisodeId: epId,
        lastEpisodeId: nextEp?.id || epId,
        ...queueSync,
      },
      true
    );

    // Auto-evict unpinned completed episode from offline cache
    void evictCompletedEpisodeIfUnpinned(epId).then(() =>
      getOfflineStorageSummary().then(setOfflineSummary).catch(() => {})
    );

    // Honor "End of Episode" sleep timer: pause cleanly without advancing playback
    if (sleepTimerModeRef.current === "end_of_episode") {
      setSleepTimerMode("off");
      setSleepTimerRemainingSec(0);
      return;
    }

    if (!nextEp) return;

    autoPlayOnLoadRef.current = true;
    setActiveEpisode(nextEp);
    setCurrentTimeMs(0);
  }, [activeEpisode.durationSec, activeEpisode.id, buildNextUpSyncPayload, durationMs, queue, syncPlaybackToCloud]);

  const handleUndoCompleted = useCallback(
    (ep: EpisodeRecord) => {
      setPlayedEpisodeIds((prev) => {
        const next = new Set(prev);
        next.delete(ep.id);
        return next;
      });
      syncPlaybackToCloud(
        {
          episodeId: ep.id,
          completed: false,
          positionMs: 0,
        },
        true
      );
      handleAddToQueue(ep, "next");
    },
    [handleAddToQueue, syncPlaybackToCloud]
  );

  // Sleep Timer countdown effect
  useEffect(() => {
    if (sleepTimerMode !== "countdown") return;
    if (sleepTimerRemainingSec <= 0) {
      ensurePodcastPaused();
      setSleepTimerMode("off");
      return;
    }
    const timer = setInterval(() => {
      setSleepTimerRemainingSec((prev) => {
        if (prev <= 1) {
          ensurePodcastPaused();
          setSleepTimerMode("off");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [ensurePodcastPaused, sleepTimerMode, sleepTimerRemainingSec]);

  const handleSelectSleepTimer = useCallback((sel: SleepTimerSelection) => {
    if (sel.mode === "off") {
      setSleepTimerMode("off");
      setSleepTimerRemainingSec(0);
    } else if (sel.mode === "end_of_episode") {
      setSleepTimerMode("end_of_episode");
      setSleepTimerRemainingSec(0);
    } else {
      setSleepTimerMode("countdown");
      setSleepTimerRemainingSec(sel.minutes * 60);
    }
  }, []);

  const sleepTimerLabel =
    sleepTimerMode === "end_of_episode"
      ? "End"
      : sleepTimerMode === "countdown" && sleepTimerRemainingSec > 0
        ? `${Math.ceil(sleepTimerRemainingSec / 60)}m`
        : null;

  // Request persistent storage on mount & sync offline cache (active + next 2 Up Next episodes)
  useEffect(() => {
    void requestPersistentStorage().then(() =>
      getOfflineStorageSummary().then(setOfflineSummary).catch(() => {})
    );
  }, []);

  const queueOrderKey = queue.map((q) => q.episodeId).join(",");
  const playedIdsKey = Array.from(playedEpisodeIds).sort().join(",");
  useEffect(() => {
    const upNextEps = queue
      .map((q) => episodesRef.current.find((e) => e.id === q.episodeId))
      .filter((e): e is EpisodeRecord => Boolean(e));

    const timer = setTimeout(() => {
      void syncUpNextOfflineCache({
        activeEpisode: activeEpisodeRef.current,
        upNextEpisodes: upNextEps,
        completedIds: playedEpisodeIds,
        maxUpNextPrefetch: 2,
      })
        .then(setOfflineSummary)
        .catch(() => {});
    }, 1200);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEpisode.id, activeEpisode.segments.length, queueOrderKey, playedIdsKey]);

  const offlineCachedIds = useMemo(
    () => new Set((offlineSummary?.cachedEpisodes || []).map((e) => e.episodeId)),
    [offlineSummary]
  );
  const offlinePinnedIds = useMemo(
    () =>
      new Set(
        (offlineSummary?.cachedEpisodes || [])
          .filter((e) => e.pinned)
          .map((e) => e.episodeId)
      ),
    [offlineSummary]
  );

  const handleToggleKeepOffline = useCallback(
    async (ep: EpisodeRecord) => {
      const nextPinned = !offlinePinnedIds.has(ep.id);
      await setEpisodeKeepOffline(ep, nextPinned);
      const summary = await getOfflineStorageSummary();
      setOfflineSummary(summary);
    },
    [offlinePinnedIds]
  );

  const handleRefreshOfflineCache = useCallback(async () => {
    const upNextEps = queue
      .map((q) => episodesRef.current.find((e) => e.id === q.episodeId))
      .filter((e): e is EpisodeRecord => Boolean(e));
    const summary = await syncUpNextOfflineCache({
      activeEpisode: activeEpisodeRef.current,
      upNextEpisodes: upNextEps,
      completedIds: playedEpisodeIds,
      maxUpNextPrefetch: 2,
    });
    setOfflineSummary(summary);
  }, [playedEpisodeIds, queue]);

  const handleClearUnpinnedCache = useCallback(async () => {
    const summary = await clearUnpinnedOfflineCache();
    setOfflineSummary(summary);
  }, []);

  const handleRequestPersistentStorage = useCallback(async () => {
    await requestPersistentStorage();
    const summary = await getOfflineStorageSummary();
    setOfflineSummary(summary);
  }, []);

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

  // Load user's saved bookmarks (and Unpack Q&A bookmarks) on mount
  useEffect(() => {
    fetch("/api/bookmarks")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!Array.isArray(data?.bookmarks)) return;
        const grouped: Record<string, EpisodeBookmark[]> = {};
        for (const bm of data.bookmarks as EpisodeBookmark[]) {
          if (!grouped[bm.episodeId]) grouped[bm.episodeId] = [];
          grouped[bm.episodeId].push(bm);
        }
        setBookmarksByEpisode(grouped);
      })
      .catch(() => {});
  }, []);

  const handleBookmarkCreated = useCallback((bm: EpisodeBookmark) => {
    setBookmarksByEpisode((prev) => {
      const existing = prev[bm.episodeId] || [];
      if (existing.some((x) => x.id === bm.id)) return prev;
      return {
        ...prev,
        [bm.episodeId]: [...existing, bm].sort((a, b) => a.timestampMs - b.timestampMs),
      };
    });
  }, []);

  const handleAddBookmark = useCallback(
    async (timestampMs: number, segmentText?: string) => {
      try {
        const res = await fetch("/api/bookmarks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            episodeId: activeEpisode.id,
            podcastTitle: activeEpisode.podcastTitle,
            episodeTitle: activeEpisode.title,
            artworkUrl: activeEpisode.artworkUrl,
            timestampMs,
            segmentText,
            attribute: "Bookmark",
          }),
        });
        const data = (await res.json()) as { bookmark?: EpisodeBookmark };
        if (res.ok && data.bookmark) {
          handleBookmarkCreated(data.bookmark);
          setBookmarkToast(`Bookmarked at ${formatTimeMs(timestampMs)}`);
          setTimeout(() => setBookmarkToast(null), 2600);
        }
      } catch {
        // ignore
      }
    },
    [activeEpisode.artworkUrl, activeEpisode.id, activeEpisode.podcastTitle, activeEpisode.title, handleBookmarkCreated]
  );

  const handleDeleteBookmark = useCallback(
    async (bookmarkId: string) => {
      setBookmarksByEpisode((prev) => ({
        ...prev,
        [activeEpisode.id]: (prev[activeEpisode.id] || []).filter((b) => b.id !== bookmarkId),
      }));
      fetch(
        `/api/bookmarks?id=${encodeURIComponent(bookmarkId)}&episodeId=${encodeURIComponent(activeEpisode.id)}`,
        { method: "DELETE" }
      ).catch(() => {});
    },
    [activeEpisode.id]
  );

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
    if (isArgueOpenRef.current) {
      audio.pause();
      setIsPlaying(false);
      return;
    }
    if (audio.paused) {
      try {
        await audio.play();
        if (isArgueOpenRef.current) {
          audio.pause();
          setIsPlaying(false);
          return;
        }
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, []);

  const currentTimeMsRef = useRef(currentTimeMs);
  currentTimeMsRef.current = currentTimeMs;
  const durationMsRef = useRef(durationMs);
  durationMsRef.current = durationMs;

  const skipSeconds = useCallback(
    (deltaSec: number) => {
      const audio = audioRef.current;
      const baseMs = audio ? audio.currentTime * 1000 : currentTimeMsRef.current;
      const maxMs =
        audio && Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration * 1000
          : durationMsRef.current;
      const nextMs = Math.max(0, Math.min(maxMs, baseMs + deltaSec * 1000));
      seekToMs(nextMs);
    },
    [seekToMs]
  );

  const skipSecondsRef = useRef(skipSeconds);
  skipSecondsRef.current = skipSeconds;
  const seekToMsRef = useRef(seekToMs);
  seekToMsRef.current = seekToMs;

  const cycleSpeed = useCallback(() => {
    setPlaybackRate((prev) => {
      const idx = SPEED_STEPS.indexOf(prev);
      return SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
    });
  }, []);

  const handlePauseAndArgue = useCallback(
    (overrideMs?: number) => {
      // Mark Unpack open synchronously BEFORE pausing so any in-flight play() or MediaSession resume is blocked
      isArgueOpenRef.current = true;
      const audio = audioRef.current;
      const exactMs =
        typeof overrideMs === "number"
          ? overrideMs
          : audio
            ? Math.round(audio.currentTime * 1000)
            : currentTimeMs;
      ensurePodcastPaused();
      setCapturedTimestampMs(exactMs);
      setIsArgueOpen(true);
    },
    [currentTimeMs, ensurePodcastPaused]
  );

  const handleResumeWithRewind = useCallback(async () => {
    const rewindTargetMs = Math.max(0, capturedTimestampMs - RESUME_REWIND_MS);
    isArgueOpenRef.current = false;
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

  // Helper to push current Media Session position state cleanly (only with valid real duration)
  const syncMediaSessionPosition = useCallback(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    if (typeof navigator.mediaSession.setPositionState !== "function") return;
    const audio = audioRef.current;
    const ep = activeEpisodeRef.current;
    const rawDurationSec =
      audio && Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : ep?.durationSec && ep.durationSec > 0
          ? ep.durationSec
          : 0;
    if (!Number.isFinite(rawDurationSec) || rawDurationSec <= 0) return;

    const rawPositionSec =
      audio && Number.isFinite(audio.currentTime)
        ? audio.currentTime
        : currentTimeMsRef.current / 1000;
    const clampedPos = Math.max(0, Math.min(rawPositionSec, rawDurationSec));
    const rate = audio?.playbackRate && audio.playbackRate > 0 ? audio.playbackRate : playbackRate;

    try {
      navigator.mediaSession.setPositionState({
        duration: rawDurationSec,
        playbackRate: rate,
        position: clampedPos,
      });
    } catch {
      // Ignore transient invalid state while metadata loads
    }
  }, [playbackRate]);

  const applyMediaSessionMetadata = useCallback((ep?: EpisodeRecord) => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const target = ep || activeEpisodeRef.current;
    if (!target) return;

    const fallbackIcon192 = `${window.location.origin}/icons/icon-192.png`;
    const fallbackIcon512 = `${window.location.origin}/icons/icon-512.png`;
    const rawArt = target.artworkUrl || "";
    const resolvedArt = rawArt
      ? rawArt.startsWith("http://") || rawArt.startsWith("https://")
        ? rawArt
        : `${window.location.origin}${rawArt.startsWith("/") ? rawArt : `/${rawArt}`}`
      : "";

    const artwork: MediaImage[] = [];
    if (resolvedArt && resolvedArt !== fallbackIcon512 && resolvedArt !== fallbackIcon192) {
      // Omit `sizes` on arbitrary third-party podcast artwork so Android/Wear OS never rejects a dimension mismatch
      artwork.push({ src: resolvedArt });
    }
    artwork.push(
      { src: fallbackIcon192, sizes: "192x192", type: "image/png" },
      { src: fallbackIcon512, sizes: "512x512", type: "image/png" }
    );

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: target.title,
        artist: target.podcastTitle,
        album: "Depthcasts",
        artwork,
      });
    } catch {
      // Ignore if MediaMetadata fails on unsupported browsers
    }
  }, []);

  const registerMediaSessionHandlers = useCallback(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;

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
      if (isArgueOpenRef.current) {
        audioRef.current?.pause();
        setIsPlaying(false);
        return;
      }
      audioRef.current?.play().then(() => setIsPlaying(true)).catch(() => {});
    });
    safeSetHandler("pause", () => {
      audioRef.current?.pause();
      setIsPlaying(false);
    });
    safeSetHandler("stop", () => {
      audioRef.current?.pause();
      setIsPlaying(false);
    });
    safeSetHandler("seekbackward", (details) => {
      skipSecondsRef.current(-(details?.seekOffset || 10));
    });
    safeSetHandler("seekforward", (details) => {
      skipSecondsRef.current(details?.seekOffset || 30);
    });
    safeSetHandler("previoustrack", () => skipSecondsRef.current(-10));
    safeSetHandler("nexttrack", () => skipSecondsRef.current(30));
    safeSetHandler("seekto", (details) => {
      if (typeof details?.seekTime === "number") {
        seekToMsRef.current(details.seekTime * 1000);
      }
    });
  }, []);

  const hasStartedPlaybackRef = useRef(false);

  // 1. Register Media Session action handlers ONCE on mount so Android SystemUI
  //    notification shade (skip back/forward) & Wear OS / Pixel Watch never lose handlers!
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    registerMediaSessionHandlers();

    return () => {
      const actions: MediaSessionAction[] = [
        "play",
        "pause",
        "stop",
        "seekbackward",
        "seekforward",
        "previoustrack",
        "nexttrack",
        "seekto",
      ];
      for (const action of actions) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          // ignore
        }
      }
    };
  }, [registerMediaSessionHandlers]);

  // 2. Update Media Session metadata ONLY when the active episode changes
  useEffect(() => {
    applyMediaSessionMetadata(activeEpisode);
  }, [
    activeEpisode,
    activeEpisode.id,
    activeEpisode.title,
    activeEpisode.podcastTitle,
    activeEpisode.artworkUrl,
    applyMediaSessionMetadata,
  ]);

  // 3. Sync Media Session playbackState & positionState ONLY after playback has begun
  //    (avoids publishing an idle/stale session before audio focus is acquired)
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    if (isPlaying) {
      hasStartedPlaybackRef.current = true;
    }
    if (!hasStartedPlaybackRef.current) return;
    navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
    syncMediaSessionPosition();
  }, [isPlaying, playbackRate, durationMs, seekTrigger, activeEpisode.id, syncMediaSessionPosition]);

  const handleSelectEpisode = (ep: EpisodeRecord, targetSeekMs?: number) => {
    const existing = episodesRef.current.find((e) => isSameEpisodeClient(e, ep));
    const canonical = upsertEpisodeInState(ep);
    const selected = existing ? { ...existing, ...canonical, id: existing.id } : canonical;

    // If switching away from another episode, flush its listening session & furthest point first
    if (!isSameEpisodeClient(selected, activeEpisode)) {
      const audio = audioRef.current;
      const prevMs = audio ? Math.round(audio.currentTime * 1000) : currentTimeMs;
      if (prevMs > 0 || unflushedListeningSecRef.current > 0) {
        syncPlaybackToCloud(
          {
            episodeId: activeEpisode.id,
            podcastTitle: activeEpisode.podcastTitle,
            episodeTitle: activeEpisode.title,
            positionMs: prevMs,
            durationMs,
            playbackRate,
            sessionEnded: true,
          },
          true
        );
      }
    }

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
    setShowNotesOpen(false);
    setShowNotesModalOpen(false);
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

  const listenedEpisodes = useMemo<ListenedEpisodeEntry[]>(() => {
    return episodes
      .map((ep): ListenedEpisodeEntry | null => {
        const prog = episodeProgressMap[ep.id] || cloudProgressRef.current[ep.id];
        const bms = bookmarksByEpisode[ep.id] || [];
        const isPlayed = playedEpisodeIds.has(ep.id) || Boolean(prog?.completed);
        const listenedSec =
          prog?.listenedSec ||
          (prog?.positionMs ? Math.round(prog.positionMs / 1000) : 0);
        if (!isPlayed && listenedSec <= 0 && bms.length === 0) return null;
        return {
          episode: ep,
          lastListenedAt:
            prog?.lastListenedAt || prog?.updatedAt || bms[bms.length - 1]?.createdAt,
          listenedSec,
          bookmarkCount: bms.length,
          questionCount: bms.filter((b) => b.attribute === "Unpack").length,
          isPlayed,
        };
      })
      .filter((x): x is ListenedEpisodeEntry => Boolean(x))
      .sort((a, b) => (b.lastListenedAt || "").localeCompare(a.lastListenedAt || ""));
  }, [bookmarksByEpisode, episodeProgressMap, episodes, playedEpisodeIds]);

  const handleUnpackEpisodeAt = useCallback(
    (ep: EpisodeRecord, timestampMs?: number) => {
      if (!isSameEpisodeClient(ep, activeEpisodeRef.current)) {
        handleSelectEpisode(ep, timestampMs);
      } else if (typeof timestampMs === "number") {
        seekToMs(timestampMs);
      }
      setTimeout(() => {
        handlePauseAndArgue(timestampMs);
      }, 60);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [handlePauseAndArgue, isSameEpisodeClient, seekToMs]
  );

  const leftNavItems: Array<{ id: AppTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: "player", label: "Player", icon: <Radio className="h-4 w-4" /> },
    {
      id: "following",
      label: "Following",
      icon: <LayoutGrid className="h-4 w-4" />,
      badge: followedPodcasts.length > 0 ? followedPodcasts.length : undefined,
    },
    { id: "playlists", label: "Playlists", icon: <FolderHeart className="h-4 w-4" /> },
    { id: "search", label: "Discover", icon: <Compass className="h-4 w-4" /> },
    {
      id: "next-up",
      label: "Up Next",
      icon: <ListMusic className="h-4 w-4" />,
      badge: queue.length > 0 ? queue.length : undefined,
    },
  ];

  const advancedNavItems: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: "settings", label: "Voice & Settings", icon: <Settings className="h-3.5 w-3.5" /> },
    { id: "sentiment", label: "Sentiment Analysis", icon: <Activity className="h-3.5 w-3.5" /> },
    { id: "library", label: "Feeds & Samples", icon: <Library className="h-3.5 w-3.5" /> },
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
        onPlay={(e) => {
          if (isArgueOpenRef.current) {
            e.currentTarget.pause();
            setIsPlaying(false);
            return;
          }
          hasStartedPlaybackRef.current = true;
          setIsPlaying(true);
          if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
            registerMediaSessionHandlers();
            applyMediaSessionMetadata();
            navigator.mediaSession.playbackState = "playing";
            syncMediaSessionPosition();
          }
        }}
        onPlaying={() => {
          hasStartedPlaybackRef.current = true;
          if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
            registerMediaSessionHandlers();
            applyMediaSessionMetadata();
            navigator.mediaSession.playbackState = "playing";
            syncMediaSessionPosition();
          }
        }}
        onPause={(e) => {
          setIsPlaying(false);
          if (typeof navigator !== "undefined" && "mediaSession" in navigator && hasStartedPlaybackRef.current) {
            navigator.mediaSession.playbackState = "paused";
            syncMediaSessionPosition();
          }
          const ms = Math.round(e.currentTarget.currentTime * 1000);
          syncPlaybackToCloud(
            {
              episodeId: activeEpisode.id,
              lastEpisodeId: activeEpisode.id,
              positionMs: ms,
              durationMs: Math.round((e.currentTarget.duration || 0) * 1000),
              playbackRate,
              sessionEnded: true,
            },
            true
          );
        }}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
            setDurationMs(Math.round(e.currentTarget.duration * 1000));
            if (hasStartedPlaybackRef.current) {
              syncMediaSessionPosition();
            }
          }
        }}
        onRateChange={() => {
          if (hasStartedPlaybackRef.current) {
            syncMediaSessionPosition();
          }
        }}
        onSeeked={() => {
          if (hasStartedPlaybackRef.current) {
            syncMediaSessionPosition();
          }
        }}
        onDurationChange={(e) => {
          if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
            setDurationMs(Math.round(e.currentTarget.duration * 1000));
            if (hasStartedPlaybackRef.current) {
              syncMediaSessionPosition();
            }
          }
        }}
        onEnded={() => {
          if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
            navigator.mediaSession.playbackState = "none";
          }
          handleEpisodeEnded();
        }}
      />

      {/* Top Sticky Header (+ Frozen Player Controls Toolbar when on Player tab) */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090b10]/95 backdrop-blur-xl">
        <div className="mx-auto max-w-5xl space-y-2.5 px-4 py-2.5">
          {/* Brand Row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icons/icon-192.png"
                alt="Depthcasts"
                className="h-8 w-8 rounded-xl object-cover shadow-lg shadow-indigo-500/25 ring-1 ring-white/15"
              />
              <div className="flex items-baseline gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">Depthcasts</h1>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <Sparkles className="h-3 w-3 text-amber-400" />
                  <span>{hasGeminiKey ? "Gemini Live" : "Local Demo Mode"}</span>
                </span>
              </div>
            </div>

            {installPrompt && (
              <button
                type="button"
                onClick={async () => {
                  await installPrompt.prompt();
                  setInstallPrompt(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-200 transition hover:bg-indigo-500/25"
              >
                <Download className="h-3.5 w-3.5" />
                Install
              </button>
            )}
          </div>

          {/* Full-width Navigation Bar: Left group (Player, Following, Playlists, Discover, Up Next) & Right group (Profile, Settings, Cast) */}
          <nav
            aria-label="Primary navigation"
            className="flex w-full items-center justify-between gap-2"
          >
            {/* Left-justified Navigation Icons */}
            <div className="flex items-center gap-1 rounded-2xl border border-white/10 bg-white/5 p-1">
              {leftNavItems.map((item, idx) => (
                <IconTooltipButton
                  key={item.id}
                  tooltip={item.label}
                  align={idx === 0 ? "left" : "center"}
                  badge={item.badge}
                  onClick={() => {
                    setActiveTab(item.id);
                    setAdvancedMenuOpen(false);
                    setViewMenuOpen(false);
                  }}
                  className={`relative flex h-8 w-8 items-center justify-center rounded-xl transition sm:h-9 sm:w-9 ${
                    activeTab === item.id
                      ? "bg-indigo-500 text-white shadow-md shadow-indigo-500/30"
                      : "text-slate-400 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {item.icon}
                </IconTooltipButton>
              ))}
            </div>

            {/* Right-justified Icons: Profile -> Settings -> Cast (rightmost) */}
            <div className="ml-auto flex items-center gap-1 rounded-2xl border border-white/10 bg-white/5 p-1">
              {/* Profile (to the left of Settings) */}
              <IconTooltipButton
                tooltip="Profile"
                ariaLabel="Profile & Analytics"
                align="center"
                onClick={() => {
                  setActiveTab("profile");
                  setAdvancedMenuOpen(false);
                  setViewMenuOpen(false);
                }}
                className={`relative flex h-8 w-8 items-center justify-center rounded-xl transition sm:h-9 sm:w-9 ${
                  activeTab === "profile"
                    ? "bg-indigo-500 text-white shadow-md shadow-indigo-500/30"
                    : "text-slate-400 hover:bg-white/10 hover:text-white"
                }`}
              >
                <User className="h-4 w-4" />
              </IconTooltipButton>

              {/* Settings (immediately to the left of Cast) */}
              <div className="relative">
                <IconTooltipButton
                  tooltip="Settings"
                  ariaLabel="Settings & Tools"
                  align="center"
                  onClick={() => setAdvancedMenuOpen((o) => !o)}
                  className={`relative flex h-8 w-8 items-center justify-center rounded-xl transition sm:h-9 sm:w-9 ${
                    isAdvancedActive || advancedMenuOpen
                      ? "bg-indigo-500 text-white shadow-md shadow-indigo-500/30"
                      : "text-slate-400 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Settings className="h-4 w-4" />
                </IconTooltipButton>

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

              {/* Cast (rightmost icon, right-justified — hidden unless Cast targets exist on network) */}
              {hasCastTargets && (
                <IconTooltipButton
                  tooltip={
                    isCasting && castDeviceName
                      ? `Casting to ${castDeviceName}`
                      : "Cast"
                  }
                  ariaLabel={isCasting ? "Disconnect Cast" : "Cast to device"}
                  align="right"
                  pulseDot={isCasting}
                  onClick={() => (isCasting ? stopCasting() : requestCast())}
                  className={`relative flex h-8 w-8 items-center justify-center rounded-xl transition sm:h-9 sm:w-9 ${
                    isCasting
                      ? "bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/50"
                      : "text-slate-400 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Cast className="h-4 w-4" />
                </IconTooltipButton>
              )}
            </div>
          </nav>
        </div>

        {/* Frozen Player Controls Bar: View dropdown + Show Highlights + Auto-scroll always pinned */}
        {activeTab === "player" && (
          <div className="border-t border-white/10 bg-[#0b0e16]/95">
            <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-2">
              <div className="flex flex-wrap items-center gap-2">
                {cloudLookupBanner && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-200">
                    <Cloud className="h-3.5 w-3.5" />
                    {cloudLookupBanner}
                  </span>
                )}
                {(isCasting || castBanner) && (
                  <span className="inline-flex items-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3 py-1 text-[11px] font-medium text-cyan-200">
                    <Cast className="h-3.5 w-3.5" />
                    <span>
                      {castBanner ||
                        (castDeviceName ? `Casting to ${castDeviceName}` : "Casting active")}
                    </span>
                    {isCasting && (
                      <button
                        type="button"
                        onClick={stopCasting}
                        className="ml-1 rounded-full bg-cyan-400/20 px-2 py-0.5 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-400/30"
                      >
                        Disconnect
                      </button>
                    )}
                  </span>
                )}
              </div>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                {bookmarkToast && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200">
                    <Bookmark className="h-3 w-3 fill-current" />
                    {bookmarkToast}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => handleAddBookmark(currentTimeMs)}
                  title={`Bookmark current moment (${formatTimeMs(currentTimeMs)})`}
                  aria-label="Bookmark current moment"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/20"
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  <span>Bookmark</span>
                </button>

                {playerLayout !== "artwork" && activeEpisode.segments.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        updatePlayerLayout(
                          playerLayout === "highlights" ? "transcript" : "highlights"
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        playerLayout === "highlights"
                          ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                          : "border-white/15 bg-white/5 text-slate-200 hover:border-sky-400/50 hover:text-white"
                      }`}
                    >
                      {loadingHighlights ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-sky-300" />
                      )}
                      {playerLayout === "highlights" ? "Full Transcript" : "Show Highlights"}
                    </button>

                    <button
                      type="button"
                      onClick={toggleTranscriptAutoScroll}
                      aria-pressed={transcriptAutoScroll}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        transcriptAutoScroll
                          ? "border-indigo-400/60 bg-indigo-500/20 text-indigo-100"
                          : "border-white/15 bg-white/5 text-slate-300 hover:text-white"
                      }`}
                    >
                      <LocateFixed className="h-3.5 w-3.5" />
                      {transcriptAutoScroll ? "Auto-scroll On" : "Auto-scroll Off"}
                    </button>
                  </>
                )}

                {/* Single "View" Dropdown Button: Artwork (default) | Transcript | Highlights | Split */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setViewMenuOpen((open) => !open)}
                    aria-haspopup="menu"
                    aria-expanded={viewMenuOpen}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white transition hover:border-indigo-400/50 hover:bg-white/10"
                  >
                    <Eye className="h-3.5 w-3.5 text-indigo-300" />
                    <span>
                      View:{" "}
                      {playerLayout === "artwork"
                        ? "Artwork"
                        : playerLayout === "transcript"
                          ? "Transcript"
                          : playerLayout === "highlights"
                            ? "Highlights"
                            : "Split"}
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                        viewMenuOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {viewMenuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 z-40 mt-2 w-52 rounded-2xl border border-white/15 bg-[#121622] p-1.5 shadow-2xl"
                    >
                      {(
                        [
                          {
                            id: "artwork",
                            label: "Artwork",
                            desc: "Centered artwork & controls",
                            icon: <ImageIcon className="h-4 w-4" />,
                          },
                          {
                            id: "transcript",
                            label: "Transcript",
                            desc: "Full synced transcript",
                            icon: <FileText className="h-4 w-4" />,
                          },
                          {
                            id: "highlights",
                            label: "Highlights",
                            desc: "Key episode moments",
                            icon: <Sparkles className="h-4 w-4" />,
                          },
                          {
                            id: "split",
                            label: "Split",
                            desc: "Artwork & transcript side by side",
                            icon: <Columns2 className="h-4 w-4" />,
                          },
                        ] as const
                      ).map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          role="menuitem"
                          onClick={() => updatePlayerLayout(option.id)}
                          className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left transition ${
                            playerLayout === option.id
                              ? "bg-indigo-500/25 text-white"
                              : "text-slate-300 hover:bg-white/10 hover:text-white"
                          }`}
                        >
                          <span className="mt-0.5 shrink-0 text-indigo-300">{option.icon}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-xs font-semibold">{option.label}</span>
                            <span className="block text-[10px] text-slate-400">{option.desc}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl px-4 pt-5">
        {activeTab === "podcast" && selectedPodcast ? (
          <PodcastDetailView
            podcast={selectedPodcast}
            isFollowed={followedPodcasts.some(
              (p) => p.feedUrl.toLowerCase() === selectedPodcast.feedUrl.toLowerCase()
            )}
            autoDownload={
              followedPodcasts.find(
                (p) => p.feedUrl.toLowerCase() === selectedPodcast.feedUrl.toLowerCase()
              )?.autoTranscribe ?? false
            }
            onToggleAutoDownload={async (nextVal) => {
              const match = followedPodcasts.find(
                (p) => p.feedUrl.toLowerCase() === selectedPodcast.feedUrl.toLowerCase()
              );
              const targetId = match?.id || selectedPodcast.followedId;
              if (targetId) {
                await handleToggleAutoTranscribe(targetId, nextVal);
              }
            }}
            onFollow={async () => {
              await handleFollowPodcast({
                feedUrl: selectedPodcast.feedUrl,
                podcastTitle: selectedPodcast.title,
                author: selectedPodcast.author,
                artworkUrl: selectedPodcast.artworkUrl,
                queueLatestNow: false,
              });
            }}
            onUnfollow={async () => {
              const match = followedPodcasts.find(
                (p) => p.feedUrl.toLowerCase() === selectedPodcast.feedUrl.toLowerCase()
              );
              const targetId = match?.id || selectedPodcast.followedId;
              if (targetId) {
                await handleUnfollowPodcast(targetId);
              }
            }}
            onBack={() => setActiveTab(selectedPodcast.returnTab)}
            onSelectEpisode={(ep) => handleSelectEpisode(ep)}
            onAddToQueue={handleAddToQueue}
            libraryEpisodes={episodes}
            queue={queue}
            isEpisodeInQueue={isEpisodeInQueue}
          />
        ) : activeTab === "search" ? (
          <DiscoverView
            onSelectEpisode={handleSelectEpisode}
            onUnpackAtTimestamp={(ep, ms) => handleUnpackEpisodeAt(ep, ms)}
            onAddToQueue={handleAddToQueue}
            isEpisodeInQueue={isEpisodeInQueue}
            followedFeedUrls={new Set(followedPodcasts.map((p) => p.feedUrl.toLowerCase()))}
            onFollowPodcast={handleFollowPodcast}
            onOpenPodcast={(pod) => {
              setSelectedPodcast({
                feedUrl: pod.feedUrl,
                title: pod.title,
                author: pod.author,
                artworkUrl: pod.artworkUrl,
                returnTab: "search",
              });
              setActiveTab("podcast");
            }}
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
            onOpenPodcast={(show) => {
              setSelectedPodcast({
                feedUrl: show.feedUrl,
                title: show.podcastTitle,
                artworkUrl: show.artworkUrl,
                followedId: show.id,
                returnTab: "following",
              });
              setActiveTab("podcast");
            }}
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
            listenedEpisodes={listenedEpisodes}
            offlineSummary={offlineSummary}
            offlinePinnedIds={offlinePinnedIds}
            onRefreshOfflineCache={handleRefreshOfflineCache}
            onClearUnpinnedCache={handleClearUnpinnedCache}
            onRequestPersistentStorage={handleRequestPersistentStorage}
            onToggleKeepOffline={handleToggleKeepOffline}
            onPlayEpisode={(ep) => handleSelectEpisode(ep)}
            onUnpackEpisode={(ep) => handleUnpackEpisodeAt(ep)}
            onOpenListeningSummary={(ep) => setSummaryEpisode(ep)}
            onUndoCompleted={handleUndoCompleted}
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
            onSortQueueByDate={handleSortQueueByDate}
            onDeleteFromLibrary={handleDeleteFromLibrary}
            onClearQueue={handleClearQueue}
            onRetryQueueItem={handleRetryQueueItem}
            onPlayEpisode={(ep) => handleSelectEpisode(ep)}
            onUnpackEpisode={(ep) => handleUnpackEpisodeAt(ep)}
            onOpenSentimentForEpisode={(ep) => {
              setActiveEpisode(ep);
              setActiveTab("sentiment");
            }}
            listenedEpisodes={listenedEpisodes}
            onOpenListeningSummary={(ep) => setSummaryEpisode(ep)}
            onUndoCompleted={handleUndoCompleted}
            onOpenFullHistory={() => setActiveTab("profile")}
            offlineCachedIds={offlineCachedIds}
            offlinePinnedIds={offlinePinnedIds}
            onToggleKeepOffline={handleToggleKeepOffline}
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
          <div className="space-y-4 pb-44">
            {playerLayout === "artwork" ? (
              /* Clean Centered Artwork Hero — Play Controls stay pinned consistently at the bottom */
              <section className="mx-auto flex max-w-xl flex-col items-center justify-center rounded-3xl border border-white/10 bg-gradient-to-b from-indigo-500/10 via-white/[0.03] to-transparent px-4 py-8 text-center sm:px-8">
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeEpisode.artworkUrl || "/icons/icon-512.png"}
                    alt={activeEpisode.podcastTitle}
                    className={`h-60 w-60 rounded-3xl object-cover shadow-2xl shadow-indigo-950/70 transition-transform duration-500 sm:h-72 sm:w-72 ${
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
                <h2 className="mt-1.5 max-w-lg text-lg font-bold text-white sm:text-2xl">
                  {activeEpisode.title}
                </h2>
              </section>
            ) : (
              /* Transcript, Highlights, or Split Layout — Player pinned at bottom of screen */
              <div
                className={
                  playerLayout === "split"
                    ? "grid gap-6 lg:grid-cols-[260px_1fr] lg:items-start"
                    : "space-y-5"
                }
              >
                {playerLayout === "split" ? (
                  /* Left sticky artwork & episode metadata card */
                  <aside className="rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.05] to-indigo-500/[0.06] p-4 lg:sticky lg:top-32">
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
                          <div className="mt-1.5">
                            <p className="line-clamp-3 text-xs leading-relaxed text-slate-300 lg:line-clamp-5">
                              {activeEpisode.description}
                            </p>
                            <button
                              type="button"
                              onClick={openShowNotesPopup}
                              className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-300 hover:text-indigo-200"
                            >
                              <Maximize2 className="h-3 w-3" />
                              View full show notes
                            </button>
                          </div>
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
                  /* Compact banner for Transcript or Highlights layout */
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
                  viewMode={playerLayout === "highlights" ? "highlights" : transcriptViewMode}
                  autoFollow={transcriptAutoScroll}
                  onToggleAutoFollow={toggleTranscriptAutoScroll}
                  hideTopControls
                  bookmarks={bookmarksByEpisode[activeEpisode.id] || []}
                  onAddBookmark={handleAddBookmark}
                  onDeleteBookmark={handleDeleteBookmark}
                  sentimentData={sentimentByEpisode[activeEpisode.id]}
                  insightHighlights={highlightsByEpisode[activeEpisode.id] || []}
                  loadingHighlights={loadingHighlights}
                  onToggleViewMode={(mode) => {
                    if (mode === "highlights") updatePlayerLayout("highlights");
                    else updatePlayerLayout(playerLayout === "split" ? "split" : "transcript");
                  }}
                  onSeekToMs={seekToMs}
                  onPauseAndArgueAtMs={(ms) => handlePauseAndArgue(ms)}
                  onEpisodeUpdated={updateEpisodeInState}
                />
              </div>
            )}

            {/* Collapsible Show Notes Section below the Podcast Player */}
            <section
              className={`rounded-2xl border border-white/10 bg-white/[0.03] ${
                playerLayout === "artwork" ? "mx-auto max-w-xl" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2 px-4 py-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowNotesOpen((open) => {
                      const next = !open;
                      if (next) void ensureFullShowNotes(activeEpisode);
                      return next;
                    });
                  }}
                  aria-expanded={showNotesOpen}
                  className="flex flex-1 items-center justify-between gap-3 py-0.5 text-left transition hover:opacity-90"
                >
                  <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-indigo-300 uppercase">
                    <FileText className="h-4 w-4" />
                    Show Notes
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                    <span>{showNotesOpen ? "Hide" : "Expand"}</span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${showNotesOpen ? "rotate-180" : ""}`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={openShowNotesPopup}
                  title="Open complete show notes in a popup"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-200 transition hover:bg-indigo-500/25 hover:text-white"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>Full View</span>
                </button>
              </div>

              {showNotesOpen && (
                <div className="space-y-3 border-t border-white/10 px-4 py-3.5 text-xs text-slate-300 sm:text-sm">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                    {activeEpisode.pubDate && (
                      <span>
                        Published{" "}
                        {Number.isFinite(Date.parse(activeEpisode.pubDate))
                          ? new Date(activeEpisode.pubDate).toLocaleDateString(undefined, {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })
                          : activeEpisode.pubDate}
                      </span>
                    )}
                    {activeEpisode.durationSec ? (
                      <span>· {formatDurationSec(activeEpisode.durationSec)}</span>
                    ) : null}
                    {loadingFullShowNotes && (
                      <span className="inline-flex items-center gap-1 text-indigo-300">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Loading complete notes…
                      </span>
                    )}
                  </div>

                  {activeEpisode.description ? (
                    <FormattedShowNotes
                      text={activeEpisode.description}
                      onSeekToMs={seekToMs}
                      className="space-y-2.5 text-xs text-slate-200 sm:text-sm"
                    />
                  ) : !loadingFullShowNotes ? (
                    <p className="text-xs text-slate-400">
                      No show notes were provided in this episode&apos;s RSS feed.
                    </p>
                  ) : null}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Persistent Bottom Player: Full docked controls on Player tab, compact Pocket Casts Mini-Player on all other tabs */}
      <AudioPlayerBar
        variant={activeTab === "player" ? "docked" : "mini"}
        visible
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
        onExpandPlayer={() => setActiveTab("player")}
        isCasting={isCasting}
        castDeviceName={castDeviceName}
        sleepTimerLabel={sleepTimerLabel}
        onSelectSleepTimer={handleSelectSleepTimer}
        queueCount={queue.length}
        onOpenUpNextDrawer={() => setUpNextDrawerOpen(true)}
      />

      {/* Up Next Quick Drawer accessible straight from Now Playing */}
      <UpNextDrawer
        isOpen={upNextDrawerOpen}
        onClose={() => setUpNextDrawerOpen(false)}
        episodes={episodes}
        activeEpisode={activeEpisode}
        queue={queue}
        onPlayEpisode={(ep) => handleSelectEpisode(ep)}
        onReorderQueue={handleReorderQueue}
        onSortQueueByDate={handleSortQueueByDate}
        onRemoveFromQueue={handleRemoveFromQueue}
        onOpenFullQueue={() => setActiveTab("next-up")}
      />

      {/* Unpack AI Drawer (with conversational TTS voice) */}
      <PauseAndUnpackDrawer
        isOpen={isArgueOpen}
        episode={activeEpisode}
        capturedTimestampMs={capturedTimestampMs}
        messages={currentEpisodeMessages}
        onMessagesChange={setCurrentEpisodeMessages}
        voiceSettings={voiceSettings}
        onEnsurePodcastPaused={ensurePodcastPaused}
        onBookmarkCreated={handleBookmarkCreated}
        onClose={() => {
          isArgueOpenRef.current = false;
          setIsArgueOpen(false);
        }}
        onResumeWithRewind={handleResumeWithRewind}
      />

      {/* Post-Listening Summary Modal (when listened, time taken, Q&A bookmarks, thesis & perspective shift) */}
      <ListeningSummaryModal
        episode={summaryEpisode}
        onClose={() => setSummaryEpisode(null)}
        onJumpToTimestamp={(ep, ms) => handleSelectEpisode(ep, ms)}
      />

      {/* Complete Show Notes Popup Modal */}
      <ShowNotesModal
        data={
          showNotesModalOpen
            ? {
                title: activeEpisode.title,
                podcastTitle: activeEpisode.podcastTitle,
                artworkUrl: activeEpisode.artworkUrl || "/icons/icon-512.png",
                pubDate: activeEpisode.pubDate,
                durationSec: activeEpisode.durationSec,
                description: activeEpisode.description,
                badgeLabel: "Complete Show Notes",
              }
            : null
        }
        loading={loadingFullShowNotes}
        onClose={() => setShowNotesModalOpen(false)}
        onSeekToMs={seekToMs}
      />
    </div>
  );
}

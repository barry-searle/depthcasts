"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { EpisodeRecord } from "./types";

interface CastMediaInfoLike {
  metadata?: unknown;
}

interface CastMediaSessionLike {
  pause?: (
    request: unknown,
    successCallback?: () => void,
    errorCallback?: () => void
  ) => void;
}

interface CastSessionLike {
  getCastDevice?: () => { friendlyName?: string };
  getMediaSession?: () => CastMediaSessionLike | null;
  loadMedia?: (request: unknown) => Promise<void>;
  endSession?: (stopCasting: boolean) => void;
}

interface CastContextLike {
  setOptions: (opts: { receiverApplicationId: string; autoJoinPolicy: string }) => void;
  requestSession: () => Promise<void>;
  getCurrentSession: () => CastSessionLike | null;
  getCastState?: () => string;
  addEventListener: (
    eventType: string,
    listener: (ev: { sessionState?: string; castState?: string }) => void
  ) => void;
  removeEventListener?: (
    eventType: string,
    listener: (ev: { sessionState?: string; castState?: string }) => void
  ) => void;
}

interface CastWindow extends Window {
  __onGCastApiAvailable?: (isAvailable: boolean) => void;
  cast?: {
    framework?: {
      CastContext: { getInstance: () => CastContextLike };
      CastContextEventType?: {
        SESSION_STATE_CHANGED: string;
        CAST_STATE_CHANGED?: string;
      };
      CastState?: {
        NO_DEVICES_AVAILABLE: string;
      };
      SessionState?: {
        SESSION_STARTED: string;
        SESSION_RESUMED: string;
        SESSION_ENDED: string;
      };
    };
  };
  chrome?: {
    cast?: {
      AutoJoinPolicy: { ORIGIN_SCOPED: string };
      Image: new (url: string) => unknown;
      media: {
        DEFAULT_MEDIA_RECEIVER_APP_ID: string;
        MediaInfo: new (contentId: string, contentType: string) => CastMediaInfoLike;
        MusicTrackMediaMetadata: new () => {
          title?: string;
          artist?: string;
          albumName?: string;
          images?: unknown[];
        };
        LoadRequest: new (mediaInfo: CastMediaInfoLike) => {
          currentTime?: number;
          autoplay?: boolean;
        };
      };
    };
  };
}

interface RemotePlaybackLike {
  state?: "connecting" | "connected" | "disconnected";
  prompt?: () => Promise<void>;
  watchAvailability?: (callback: (available: boolean) => void) => Promise<number>;
  cancelWatchAvailability?: (id?: number) => Promise<void>;
  addEventListener?: (event: string, listener: () => void) => void;
  removeEventListener?: (event: string, listener: () => void) => void;
}

type AudioWithRemote = HTMLAudioElement & {
  remote?: RemotePlaybackLike;
  webkitShowPlaybackTargetPicker?: () => void;
};

export interface CastMediaPayload {
  episode: EpisodeRecord;
  currentTimeSec: number;
  autoplay: boolean;
}

export function inferAudioMimeType(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes(".m4a") || lower.includes(".mp4")) return "audio/mp4";
  if (lower.includes(".ogg") || lower.includes(".oga")) return "audio/ogg";
  if (lower.includes(".wav")) return "audio/wav";
  if (lower.includes(".aac")) return "audio/aac";
  return "audio/mpeg";
}

export function useCast({
  audioRef,
  activeEpisode,
  currentTimeMs,
  isPlaying,
  onPauseLocalAudio,
}: {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  activeEpisode: EpisodeRecord;
  currentTimeMs: number;
  isPlaying: boolean;
  onPauseLocalAudio: () => void;
}) {
  const [cafReady, setCafReady] = useState(false);
  const [cafTargetsAvailable, setCafTargetsAvailable] = useState(false);
  const [remoteTargetsAvailable, setRemoteTargetsAvailable] = useState(false);
  const [isCasting, setIsCasting] = useState(false);
  const [castDeviceName, setCastDeviceName] = useState<string | null>(null);
  const [castBanner, setCastBanner] = useState<string | null>(null);
  const bannerTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showCastBanner = useCallback((message: string, durationMs = 4500) => {
    setCastBanner(message);
    if (bannerTimeoutRef.current) clearTimeout(bannerTimeoutRef.current);
    bannerTimeoutRef.current = setTimeout(() => setCastBanner(null), durationMs);
  }, []);

  const loadEpisodeIntoCafSession = useCallback(
    async (session: CastSessionLike, payload: CastMediaPayload) => {
      const w = window as unknown as CastWindow;
      const mediaNs = w.chrome?.cast?.media;
      if (!mediaNs || !session.loadMedia) return;

      const mediaInfo = new mediaNs.MediaInfo(
        payload.episode.audioUrl,
        inferAudioMimeType(payload.episode.audioUrl)
      );
      const metadata = new mediaNs.MusicTrackMediaMetadata();
      metadata.title = payload.episode.title;
      metadata.artist = payload.episode.podcastTitle;
      metadata.albumName = "Depthcasts";
      if (payload.episode.artworkUrl && w.chrome?.cast?.Image) {
        const absArt = payload.episode.artworkUrl.startsWith("http")
          ? payload.episode.artworkUrl
          : `${window.location.origin}${payload.episode.artworkUrl}`;
        metadata.images = [new w.chrome.cast.Image(absArt)];
      }
      mediaInfo.metadata = metadata;

      const request = new mediaNs.LoadRequest(mediaInfo);
      request.currentTime = Math.max(0, payload.currentTimeSec);
      request.autoplay = payload.autoplay;
      await session.loadMedia(request);
      onPauseLocalAudio();
    },
    [onPauseLocalAudio]
  );

  // Load Google Cast Web Sender SDK (CAF) once on mount on desktop browsers only.
  // On Android mobile Chrome/PWAs, W3C Remote Playback (`audio.remote.prompt()`) handles Cast natively
  // without injecting desktop cast_sender.js which can interfere with Android MediaSession / Pixel Watch controls.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      return () => {
        if (bannerTimeoutRef.current) clearTimeout(bannerTimeoutRef.current);
      };
    }
    const w = window as unknown as CastWindow;

    const initCaf = () => {
      try {
        const ctx = w.cast?.framework?.CastContext?.getInstance();
        const receiverId = w.chrome?.cast?.media?.DEFAULT_MEDIA_RECEIVER_APP_ID;
        const autoJoin = w.chrome?.cast?.AutoJoinPolicy?.ORIGIN_SCOPED;
        if (!ctx || !receiverId || !autoJoin) return;

        ctx.setOptions({
          receiverApplicationId: receiverId,
          autoJoinPolicy: autoJoin,
        });
        setCafReady(true);

        const noDevicesState =
          w.cast?.framework?.CastState?.NO_DEVICES_AVAILABLE || "NO_DEVICES_AVAILABLE";
        const initialCastState = ctx.getCastState?.();
        if (initialCastState) {
          setCafTargetsAvailable(initialCastState !== noDevicesState);
        }

        const castStateEvent = w.cast?.framework?.CastContextEventType?.CAST_STATE_CHANGED;
        if (castStateEvent) {
          ctx.addEventListener(castStateEvent, (ev) => {
            if (ev.castState) {
              setCafTargetsAvailable(ev.castState !== noDevicesState);
            }
          });
        }

        const eventType = w.cast?.framework?.CastContextEventType?.SESSION_STATE_CHANGED;
        const states = w.cast?.framework?.SessionState;
        if (eventType && states) {
          ctx.addEventListener(eventType, (ev) => {
            if (
              ev.sessionState === states.SESSION_STARTED ||
              ev.sessionState === states.SESSION_RESUMED
            ) {
              const session = ctx.getCurrentSession();
              const name = session?.getCastDevice?.()?.friendlyName || "Cast device";
              setIsCasting(true);
              setCastDeviceName(name);
            } else if (ev.sessionState === states.SESSION_ENDED) {
              setIsCasting(false);
              setCastDeviceName(null);
            }
          });
        }
      } catch {
        // Ignore if Cast SDK cannot initialize in this browser
      }
    };

    if (w.cast?.framework?.CastContext) {
      initCaf();
      return;
    }

    w.__onGCastApiAvailable = (isAvailable: boolean) => {
      if (isAvailable) initCaf();
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src*="cast_sender.js"]'
    );
    if (!existingScript) {
      const script = document.createElement("script");
      script.src = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
      script.async = true;
      document.head.appendChild(script);
    }

    return () => {
      if (bannerTimeoutRef.current) clearTimeout(bannerTimeoutRef.current);
    };
  }, []);

  // Track W3C Remote Playback API device availability & state changes on the <audio> element
  useEffect(() => {
    const audio = audioRef.current as AudioWithRemote | null;
    const remote = audio?.remote;
    if (!remote) return;

    let cancelled = false;
    let watchId: number | undefined;

    if (typeof remote.watchAvailability === "function") {
      remote
        .watchAvailability((available) => {
          if (!cancelled) setRemoteTargetsAvailable(Boolean(available));
        })
        .then((id) => {
          if (cancelled) {
            remote.cancelWatchAvailability?.(id).catch(() => {});
          } else {
            watchId = id;
          }
        })
        .catch(() => {
          if (!cancelled) setRemoteTargetsAvailable(false);
        });
    }

    const onConnect = () => {
      setIsCasting(true);
      setCastDeviceName("Cast device");
    };
    const onDisconnect = () => {
      setIsCasting(false);
      setCastDeviceName(null);
    };

    remote.addEventListener?.("connect", onConnect);
    remote.addEventListener?.("disconnect", onDisconnect);
    return () => {
      cancelled = true;
      if (typeof watchId === "number") {
        remote.cancelWatchAvailability?.(watchId).catch(() => {});
      }
      remote.removeEventListener?.("connect", onConnect);
      remote.removeEventListener?.("disconnect", onDisconnect);
    };
  }, [audioRef]);

  // Keep an active CAF Cast session in sync when the user switches episodes
  useEffect(() => {
    if (!isCasting || !cafReady) return;
    const w = window as unknown as CastWindow;
    const session = w.cast?.framework?.CastContext?.getInstance()?.getCurrentSession();
    if (!session) return;

    loadEpisodeIntoCafSession(session, {
      episode: activeEpisode,
      currentTimeSec: currentTimeMs / 1000,
      autoplay: true,
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEpisode.id]);

  const pauseCast = useCallback(() => {
    try {
      const w = window as unknown as CastWindow;
      const session = w.cast?.framework?.CastContext?.getInstance()?.getCurrentSession();
      const mediaSession = session?.getMediaSession?.();
      mediaSession?.pause?.(null);
    } catch {
      // ignore if no active Cast media session
    }
  }, []);

  const stopCasting = useCallback(() => {
    const w = window as unknown as CastWindow;
    const session = w.cast?.framework?.CastContext?.getInstance()?.getCurrentSession();
    if (session?.endSession) {
      session.endSession(true);
    }
    setIsCasting(false);
    setCastDeviceName(null);
    showCastBanner("Disconnected from Cast device.");
  }, [showCastBanner]);

  const requestCast = useCallback(async () => {
    const w = window as unknown as CastWindow;

    // 1. Prefer Google Cast Web Sender SDK (CAF) when available
    if (cafReady && w.cast?.framework?.CastContext) {
      try {
        const ctx = w.cast.framework.CastContext.getInstance();
        const existing = ctx.getCurrentSession();
        if (existing) {
          const name = existing.getCastDevice?.()?.friendlyName || "Cast device";
          await loadEpisodeIntoCafSession(existing, {
            episode: activeEpisode,
            currentTimeSec: currentTimeMs / 1000,
            autoplay: isPlaying || true,
          });
          setIsCasting(true);
          setCastDeviceName(name);
          showCastBanner(`Casting "${activeEpisode.title}" to ${name}`);
          return;
        }

        await ctx.requestSession();
        const session = ctx.getCurrentSession();
        if (session) {
          const name = session.getCastDevice?.()?.friendlyName || "Cast device";
          await loadEpisodeIntoCafSession(session, {
            episode: activeEpisode,
            currentTimeSec: currentTimeMs / 1000,
            autoplay: true,
          });
          setIsCasting(true);
          setCastDeviceName(name);
          showCastBanner(`Casting "${activeEpisode.title}" to ${name}`);
        }
        return;
      } catch (err) {
        const code = typeof err === "string" ? err : (err as { code?: string })?.code || "";
        if (code === "cancel" || code === "CANCEL") return;
        // Fall through to browser Remote Playback API
      }
    }

    // 2. Fallback: W3C Remote Playback API (built into Chrome on Android & Desktop)
    const audio = audioRef.current as AudioWithRemote | null;
    if (audio?.remote && typeof audio.remote.prompt === "function") {
      try {
        await audio.remote.prompt();
        return;
      } catch (err) {
        const name = (err as { name?: string })?.name || "";
        if (name === "NotAllowedError" || name === "AbortError") return;
        if (name === "NotFoundError") {
          showCastBanner(
            "No Cast devices found on this Wi-Fi network. Make sure your Cast speaker or TV is powered on."
          );
          return;
        }
      }
    }

    // 3. Fallback: Safari / WebKit AirPlay picker
    if (audio && typeof audio.webkitShowPlaybackTargetPicker === "function") {
      audio.webkitShowPlaybackTargetPicker();
      return;
    }

    // 4. Informative fallback for unsupported browsers
    showCastBanner(
      "Cast requires Google Chrome (desktop or Android) on the same Wi-Fi network as a Cast-enabled device."
    );
  }, [
    activeEpisode,
    audioRef,
    cafReady,
    currentTimeMs,
    isPlaying,
    loadEpisodeIntoCafSession,
    showCastBanner,
  ]);

  const hasCastTargets = isCasting || cafTargetsAvailable || remoteTargetsAvailable;

  return {
    isCasting,
    hasCastTargets,
    castDeviceName,
    castBanner,
    requestCast,
    pauseCast,
    stopCasting,
  };
}

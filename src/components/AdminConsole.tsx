"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Shield,
  Database,
  Users,
  Cpu,
  HardDrive,
  LogOut,
  Plus,
  Trash2,
  Loader2,
  Eye,
  X,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ArrowLeft,
  Save,
  Cloud,
  Laptop,
  Zap,
  Volume2,
  Square,
  ListChecks,
  DollarSign,
  ScrollText,
  Play,
} from "lucide-react";
import type {
  AdminUser,
  GcsObjectInfo,
  UserLevel,
  VoiceSetupConfig,
  WhisperPoolConfig,
} from "@/lib/admin-store";
import type { CloudEpisodeMetadata } from "@/lib/cloud-transcript-store";
import type { TranscriptionJob } from "@/lib/transcription-jobs";
import type { AdminLogEntry } from "@/lib/admin-logs";
import type { LiveWhisperHealth } from "@/lib/whisper-client";
import { CLOUD_TTS_VOICES } from "@/lib/voice-settings";
import { formatDurationSec, formatTimeMs } from "@/lib/time";

interface AdminConsoleProps {
  initialUser: AdminUser | null;
  googleOAuthConfigured: boolean;
  initialError?: string | null;
}

type AdminTab = "queue" | "logs" | "storage" | "users" | "whisper" | "voices";

interface QueueSummary {
  totalJobs: number;
  queuedCount: number;
  transcribingCount: number;
  stalledCount?: number;
  completedCount: number;
  failedCount: number;
  totalUserPaidUsd: number;
  totalEstimatedCostUsd: number;
  totalActualCostUsd: number;
  netMarginUsd: number;
}

export function AdminConsole({
  initialUser,
  googleOAuthConfigured,
  initialError,
}: AdminConsoleProps) {
  const [user, setUser] = useState<AdminUser | null>(initialUser);
  const [activeTab, setActiveTab] = useState<AdminTab>("queue");
  const [authError, setAuthError] = useState<string | null>(initialError || null);
  const [signingInDev, setSigningInDev] = useState(false);

  // Whisper Queue tab state
  const [jobs, setJobs] = useState<TranscriptionJob[]>([]);
  const [queueSummary, setQueueSummary] = useState<QueueSummary | null>(null);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [selectedJob, setSelectedJob] = useState<TranscriptionJob | null>(null);
  const [resumingJobId, setResumingJobId] = useState<string | null>(null);

  // Admin Log Viewer tab state
  const [adminLogs, setAdminLogs] = useState<AdminLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logFilter, setLogFilter] = useState<"all" | "job" | "pool_scaling" | "benchmark" | "errors">("all");
  const [logSearch, setLogSearch] = useState("");

  // Storage tab state
  const [firestoreEpisodes, setFirestoreEpisodes] = useState<CloudEpisodeMetadata[]>([]);
  const [gcsTranscripts, setGcsTranscripts] = useState<GcsObjectInfo[]>([]);
  const [loadingStorage, setLoadingStorage] = useState(false);
  const [previewObject, setPreviewObject] = useState<{ path: string; content: unknown } | null>(
    null
  );
  const [loadingPreview, setLoadingPreview] = useState(false);

  // Users tab state
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newLevel, setNewLevel] = useState<UserLevel>("user");
  const [savingUser, setSavingUser] = useState(false);
  const [confirmDeleteEmail, setConfirmDeleteEmail] = useState<string | null>(null);
  const [deletingEmail, setDeletingEmail] = useState<string | null>(null);
  const [userNotice, setUserNotice] = useState<string | null>(null);

  // Whisper pool tab state
  const [whisperConfig, setWhisperConfig] = useState<WhisperPoolConfig | null>(null);
  const [savedWhisperConfig, setSavedWhisperConfig] = useState<WhisperPoolConfig | null>(null);
  const [liveWhisperHealth, setLiveWhisperHealth] = useState<LiveWhisperHealth | null>(null);
  const [pingingHealth, setPingingHealth] = useState(false);
  const [releasingPool, setReleasingPool] = useState(false);
  const [releasePoolMessage, setReleasePoolMessage] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const [loadingWhisper, setLoadingWhisper] = useState(false);
  const [savingWhisper, setSavingWhisper] = useState(false);
  const [whisperNotice, setWhisperNotice] = useState<string | null>(null);

  // Voice setup tab state
  const [voiceConfig, setVoiceConfig] = useState<VoiceSetupConfig | null>(null);
  const [elevenLabsConfigured, setElevenLabsConfigured] = useState(false);
  const [elevenLabsVoices, setElevenLabsVoices] = useState<
    Array<{ voiceId: string; name: string; category?: string }>
  >([]);
  const [loadingVoice, setLoadingVoice] = useState(false);
  const [savingVoice, setSavingVoice] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [loadingPreviewVoiceId, setLoadingPreviewVoiceId] = useState<string | null>(null);
  const voiceAudioRef = React.useRef<HTMLAudioElement | null>(null);
  const voiceBlobUrlRef = React.useRef<string | null>(null);

  const stopVoicePreview = () => {
    if (voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      voiceAudioRef.current = null;
    }
    if (voiceBlobUrlRef.current) {
      URL.revokeObjectURL(voiceBlobUrlRef.current);
      voiceBlobUrlRef.current = null;
    }
    setPreviewingVoiceId(null);
    setLoadingPreviewVoiceId(null);
  };

  const loadQueue = useCallback(async () => {
    setLoadingQueue(true);
    try {
      const res = await fetch("/api/admin/whisper-queue", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setJobs(data.jobs || []);
        setQueueSummary(data.summary || null);
      }
    } finally {
      setLoadingQueue(false);
    }
  }, []);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const res = await fetch("/api/admin/logs", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setAdminLogs(data.logs || []);
      }
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  const loadStorage = useCallback(async () => {
    setLoadingStorage(true);
    try {
      const res = await fetch("/api/admin/storage");
      if (res.ok) {
        const data = await res.json();
        setFirestoreEpisodes(data.firestoreEpisodes || []);
        setGcsTranscripts(data.gcsTranscripts || []);
      }
    } finally {
      setLoadingStorage(false);
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const res = await fetch("/api/admin/users");
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users || []);
      }
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  const loadWhisperConfig = useCallback(async () => {
    setLoadingWhisper(true);
    try {
      const res = await fetch("/api/admin/whisper-pool", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setWhisperConfig(data.config || null);
        setSavedWhisperConfig(data.config || null);
      }
    } finally {
      setLoadingWhisper(false);
    }
  }, []);

  const pingLiveWhisperHealth = useCallback(async () => {
    setPingingHealth(true);
    try {
      const res = await fetch("/api/admin/whisper-pool?ping=true", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setLiveWhisperHealth(data.liveHealth || null);
      }
    } finally {
      setPingingHealth(false);
    }
  }, []);

  const releaseCloudRunPool = useCallback(async () => {
    setReleasingPool(true);
    setReleasePoolMessage(null);
    try {
      const res = await fetch("/api/admin/whisper-pool/release", {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setReleasePoolMessage({
          kind: "error",
          text: data.error || "Failed to release Cloud Run pool.",
        });
      } else {
        setLiveWhisperHealth(null);
        setReleasePoolMessage({
          kind: "ok",
          text: data.message || "Cloud Run pool released to 0 instances.",
        });
      }
    } catch (err) {
      setReleasePoolMessage({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to release Cloud Run pool.",
      });
    } finally {
      setReleasingPool(false);
    }
  }, []);

  const loadVoiceConfig = useCallback(async () => {
    setLoadingVoice(true);
    try {
      const res = await fetch("/api/admin/voice-setup");
      if (res.ok) {
        const data = await res.json();
        setVoiceConfig(data.config || null);
        setElevenLabsConfigured(Boolean(data.elevenLabsConfigured));
        setElevenLabsVoices(Array.isArray(data.elevenLabsVoices) ? data.elevenLabsVoices : []);
      }
    } finally {
      setLoadingVoice(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    loadQueue();
    loadLogs();
    loadStorage();
    loadUsers();
    loadWhisperConfig();
    loadVoiceConfig();
  }, [user, loadQueue, loadLogs, loadStorage, loadUsers, loadWhisperConfig, loadVoiceConfig]);

  // Refresh the active tab whenever the admin switches tabs so logs/queue never go stale
  useEffect(() => {
    if (!user) return;
    if (activeTab === "logs") {
      loadLogs();
    } else if (activeTab === "queue") {
      loadQueue();
    } else if (activeTab === "storage") {
      loadStorage();
    } else if (activeTab === "whisper") {
      loadWhisperConfig();
    }
  }, [activeTab, user, loadLogs, loadQueue, loadStorage, loadWhisperConfig]);

  useEffect(() => {
    return () => stopVoicePreview();
  }, []);

  // Auto-refresh the selected Whisper job every 3 seconds while queued/transcribing
  useEffect(() => {
    if (
      !selectedJob ||
      (selectedJob.status !== "queued" && selectedJob.status !== "transcribing")
    ) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/admin/whisper-queue?episodeId=${encodeURIComponent(selectedJob.episodeId)}`
        );
        if (res.ok) {
          const data = await res.json();
          if (data.job) {
            setSelectedJob(data.job as TranscriptionJob);
            setJobs((prev) =>
              prev.map((j) => (j.episodeId === data.job.episodeId ? (data.job as TranscriptionJob) : j))
            );
          }
        }
      } catch {
        // ignore transient poll error
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [selectedJob]);

  async function handleDevGcloudSignIn() {
    setSigningInDev(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/admin/auth/dev-gcloud", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Sign-in failed.");
      }
      setUser(data.user as AdminUser);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setSigningInDev(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/auth/logout", { method: "POST" });
    setUser(null);
  }

  async function handlePreviewGcs(objectPath: string) {
    setLoadingPreview(true);
    try {
      const res = await fetch(
        `/api/admin/storage?objectPath=${encodeURIComponent(objectPath)}`
      );
      const data = await res.json();
      if (res.ok) {
        setPreviewObject({ path: objectPath, content: data.content });
      }
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleProvisionUser(e: React.FormEvent) {
    e.preventDefault();
    if (!newEmail.trim()) return;
    setSavingUser(true);
    setUserNotice(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: newEmail.trim(),
          name: newName.trim() || undefined,
          level: newLevel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to provision user.");
      setNewEmail("");
      setNewName("");
      setNewLevel("user");
      setUserNotice(`Provisioned ${data.user.email} (${data.user.level}).`);
      await loadUsers();
    } catch (err) {
      setUserNotice(err instanceof Error ? err.message : "Failed to provision user.");
    } finally {
      setSavingUser(false);
    }
  }

  async function handleToggleUserLevel(target: AdminUser) {
    const nextLevel: UserLevel = target.level === "admin" ? "user" : "admin";
    setUserNotice(null);
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: target.email, level: nextLevel }),
    });
    const data = await res.json();
    if (!res.ok) {
      setUserNotice(data.error || "Failed to update user.");
      return;
    }
    await loadUsers();
  }

  async function handleDeleteUser(email: string) {
    setDeletingEmail(email);
    setUserNotice(null);
    try {
      const res = await fetch(`/api/admin/users?email=${encodeURIComponent(email)}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as {
        error?: string;
        deleted?: string;
        report?: {
          deletedPlaybackDocs?: number;
          deletedFollowedPodcasts?: number;
          deletedBookmarks?: number;
        };
      };
      if (!res.ok) {
        setUserNotice(data.error || "Failed to delete user.");
        return;
      }
      setConfirmDeleteEmail(null);
      const r = data.report;
      const details = r
        ? ` Removed profile, listening history & queue (${r.deletedPlaybackDocs || 0} sync doc${r.deletedPlaybackDocs === 1 ? "" : "s"}), ${r.deletedFollowedPodcasts || 0} followed show${r.deletedFollowedPodcasts === 1 ? "" : "s"}, and ${r.deletedBookmarks || 0} bookmark/Q&A record${r.deletedBookmarks === 1 ? "" : "s"}.`
        : "";
      setUserNotice(`Permanently deleted ${email}.${details}`);
      await loadUsers();
    } catch (err) {
      setUserNotice(err instanceof Error ? err.message : "Failed to delete user.");
    } finally {
      setDeletingEmail(null);
    }
  }

  async function handleSaveWhisperConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!whisperConfig) return;
    setSavingWhisper(true);
    setWhisperNotice(null);
    try {
      const res = await fetch("/api/admin/whisper-pool", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(whisperConfig),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save Whisper pool config.");
      setWhisperConfig(data.config as WhisperPoolConfig);
      setSavedWhisperConfig(data.config as WhisperPoolConfig);
      setWhisperNotice("Saved Whisper pool configuration to Firestore (config/whisper_pool).");
    } catch (err) {
      setWhisperNotice(err instanceof Error ? err.message : "Failed to save config.");
    } finally {
      setSavingWhisper(false);
    }
  }

  async function handleSaveVoiceConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!voiceConfig) return;
    setSavingVoice(true);
    setVoiceNotice(null);
    try {
      const res = await fetch("/api/admin/voice-setup", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(voiceConfig),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save voice setup.");
      setVoiceConfig(data.config as VoiceSetupConfig);
      setVoiceNotice("Saved Voice Setup to Firestore (config/voice_setup).");
    } catch (err) {
      setVoiceNotice(err instanceof Error ? err.message : "Failed to save voice setup.");
    } finally {
      setSavingVoice(false);
    }
  }

  async function handlePreviewCloudVoice(voiceId: string) {
    if (previewingVoiceId === voiceId) {
      stopVoicePreview();
      return;
    }
    stopVoicePreview();
    setLoadingPreviewVoiceId(voiceId);
    try {
      const isEleven = voiceId.startsWith("elevenlabs:");
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: isEleven
            ? "This is a live preview of your ElevenLabs voice paired with Gemini insights on Depthcasts."
            : "This is a live preview of your Google Cloud Chirp 3 HD sparring voice on Depthcasts.",
          voiceName: voiceId,
          ...(isEleven && voiceConfig?.elevenLabsModelId
            ? { modelId: voiceConfig.elevenLabsModelId }
            : {}),
          speakingRate: voiceConfig?.defaultSpeakingRate ?? 1.05,
        }),
      });
      if (!res.ok) throw new Error("TTS preview failed.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      voiceBlobUrlRef.current = url;
      const audio = new Audio(url);
      voiceAudioRef.current = audio;
      audio.onplay = () => {
        setLoadingPreviewVoiceId(null);
        setPreviewingVoiceId(voiceId);
      };
      audio.onended = () => stopVoicePreview();
      audio.onerror = () => stopVoicePreview();
      await audio.play();
    } catch {
      stopVoicePreview();
    }
  }

  async function handleResumeStalledJob(episodeId: string) {
    setResumingJobId(episodeId);
    try {
      // Kick off streaming transcription (automatically resumes from GCS checkpoint if present)
      fetch("/api/episodes/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ episodeId }),
      }).catch(() => {});
      setTimeout(() => {
        loadQueue();
        loadLogs();
        setResumingJobId(null);
      }, 1500);
    } catch {
      setResumingJobId(null);
    }
  }

  // Unauthenticated / Unauthorized Gate
  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#07090e] px-4 text-slate-100">
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.03] p-6 shadow-2xl sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-amber-500 shadow-lg shadow-rose-500/20">
              <Shield className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Depthcasts Admin</h1>
              <p className="text-xs text-slate-400">
                Google OAuth + Firestore RBAC (<code className="text-amber-300">level: admin</code>)
              </p>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-slate-300">
            Access is restricted to Google accounts provisioned with{" "}
            <code className="rounded bg-white/10 px-1 py-0.5 text-amber-200">level = &quot;admin&quot;</code>{" "}
            in the Firestore <code className="rounded bg-white/10 px-1 py-0.5">users</code> table
            (seeded with <code className="text-indigo-300">barry.searle@gmail.com</code>).
          </p>

          {authError && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{authError}</span>
            </div>
          )}

          <div className="mt-6 space-y-3">
            {googleOAuthConfigured ? (
              <a
                href="/api/admin/auth/login"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-slate-200"
              >
                Sign in with Google
              </a>
            ) : (
              <>
                <button
                  type="button"
                  disabled={signingInDev}
                  onClick={handleDevGcloudSignIn}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-60"
                >
                  {signingInDev ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Shield className="h-4 w-4" />
                  )}
                  Sign in with Local Google Identity (gcloud)
                </button>
                <p className="text-[11px] leading-relaxed text-slate-400">
                  To enable browser Google OAuth redirect login, set{" "}
                  <code className="text-slate-200">GOOGLE_OAUTH_CLIENT_ID</code> and{" "}
                  <code className="text-slate-200">GOOGLE_OAUTH_CLIENT_SECRET</code> in{" "}
                  <code className="text-slate-200">.env.local</code>.
                </p>
              </>
            )}
          </div>

          <div className="mt-6 border-t border-white/10 pt-4 text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Depthcasts Player
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      {/* Admin Header */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#07090e]/95 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 shadow-lg shadow-rose-500/20">
              <Shield className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white">Depthcasts Admin</h1>
              <p className="text-[11px] text-slate-400">
                Signed in as <span className="text-indigo-300">{user.email}</span> (admin)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <nav className="flex rounded-xl border border-white/10 bg-white/5 p-1">
              {(
                [
                  { id: "queue", label: "Whisper Queue", icon: <ListChecks className="h-3.5 w-3.5" /> },
                  { id: "logs", label: "Logs", icon: <ScrollText className="h-3.5 w-3.5" /> },
                  { id: "storage", label: "Firestore & GCS", icon: <Database className="h-3.5 w-3.5" /> },
                  { id: "users", label: "Users", icon: <Users className="h-3.5 w-3.5" /> },
                  { id: "whisper", label: "Whisper Pool", icon: <Cpu className="h-3.5 w-3.5" /> },
                  { id: "voices", label: "Voice Setup", icon: <Volume2 className="h-3.5 w-3.5" /> },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    activeTab === t.id
                      ? "bg-indigo-500 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {t.icon}
                  {t.label}
                </button>
              ))}
            </nav>

            <Link
              href="/"
              className="hidden items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white sm:inline-flex"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              App
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-rose-500/15 hover:text-rose-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        {/* TAB 0: Whisper Transcription Queue & Cost Economics */}
        {activeTab === "queue" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">
                  Whisper Transcription Queue &amp; Cost Economics
                </h2>
                <p className="text-xs text-slate-400">
                  Live view of queued, active, and completed Whisper jobs, requesting user, amount
                  paid, and estimated/actual GCP Cloud Run compute cost.
                </p>
              </div>
              <button
                type="button"
                onClick={loadQueue}
                disabled={loadingQueue}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingQueue ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            {/* KPI Summary Cards */}
            {queueSummary && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    Queued / Active
                  </p>
                  <p className="mt-1.5 text-2xl font-bold text-white">
                    {queueSummary.queuedCount + queueSummary.transcribingCount}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {queueSummary.queuedCount} queued · {queueSummary.transcribingCount} running ·{" "}
                    {queueSummary.completedCount} done
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="flex items-center gap-1 text-[11px] font-semibold tracking-wider text-emerald-300 uppercase">
                    <DollarSign className="h-3.5 w-3.5" />
                    Total User Paid
                  </p>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-300">
                    ${queueSummary.totalUserPaidUsd.toFixed(2)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Across {queueSummary.totalJobs} tracked job{queueSummary.totalJobs === 1 ? "" : "s"}
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="flex items-center gap-1 text-[11px] font-semibold tracking-wider text-amber-300 uppercase">
                    <Cpu className="h-3.5 w-3.5" />
                    Whisper Compute Cost
                  </p>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-amber-200">
                    ${queueSummary.totalActualCostUsd.toFixed(4)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Est. total: ${queueSummary.totalEstimatedCostUsd.toFixed(4)}
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    Net Margin (Paid − Cost)
                  </p>
                  <p
                    className={`mt-1.5 font-mono text-2xl font-bold ${
                      queueSummary.netMarginUsd >= 0 ? "text-emerald-300" : "text-rose-300"
                    }`}
                  >
                    {queueSummary.netMarginUsd >= 0 ? "+" : "-"}$
                    {Math.abs(queueSummary.netMarginUsd).toFixed(4)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Based on Cloud Run us-central1 rates
                  </p>
                </div>
              </div>
            )}

            {/* Jobs Table */}
            <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-indigo-300 uppercase">
                  <ListChecks className="h-4 w-4" />
                  Transcription Jobs ({jobs.length})
                </span>
              </div>

              {jobs.length === 0 ? (
                <p className="p-5 text-xs text-slate-400">
                  No episodes have been queued for Whisper transcription yet. Add an episode to{" "}
                  <strong>Next Up</strong> or click <strong>Transcribe with Whisper</strong> to see
                  live queue entries and cost estimates here.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 bg-black/30 text-[11px] text-slate-400 uppercase">
                      <tr>
                        <th className="px-4 py-2.5">Episode</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5">Requested By</th>
                        <th className="px-4 py-2.5">User Paid</th>
                        <th className="px-4 py-2.5">Whisper Cost</th>
                        <th className="px-4 py-2.5">Margin</th>
                        <th className="px-4 py-2.5">Updated</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {jobs.map((job) => {
                        const effectiveCost =
                          typeof job.actualCostUsd === "number"
                            ? job.actualCostUsd
                            : job.estimatedCostUsd;
                        const margin = (job.userPaidUsd || 0) - effectiveCost;
                        return (
                          <tr
                            key={job.id}
                            onClick={() => setSelectedJob(job)}
                            className="cursor-pointer transition hover:bg-indigo-500/10"
                          >
                            <td className="px-4 py-3">
                              <p className="font-semibold text-white">{job.episodeTitle}</p>
                              <p className="text-[11px] text-indigo-300">
                                {job.podcastTitle}
                                {job.durationSec > 0
                                  ? ` · ${formatDurationSec(job.durationSec)}`
                                  : ""}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                  job.status === "completed"
                                    ? "bg-emerald-500/20 text-emerald-200"
                                    : job.status === "transcribing"
                                      ? "bg-indigo-500/20 text-indigo-200"
                                      : job.status === "stalled"
                                        ? "bg-orange-500/25 text-orange-200"
                                        : job.status === "queued"
                                          ? "bg-amber-400/20 text-amber-200"
                                          : job.status === "failed"
                                            ? "bg-rose-500/20 text-rose-200"
                                            : "bg-white/10 text-slate-400"
                                }`}
                              >
                                {job.status === "transcribing"
                                  ? `Transcribing ${job.progressPct}%`
                                  : job.status}
                              </span>
                              {(job.status === "stalled" || job.status === "failed") && (
                                <button
                                  type="button"
                                  disabled={resumingJobId === job.episodeId}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleResumeStalledJob(job.episodeId);
                                  }}
                                  className="ml-2 inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-400/25 disabled:opacity-50"
                                >
                                  <Play className="h-2.5 w-2.5 fill-current" />
                                  {job.checkpointSec
                                    ? `Resume @${formatTimeMs(job.checkpointSec * 1000)}`
                                    : "Resume"}
                                </button>
                              )}
                              {job.error && (job.status === "failed" || job.status === "stalled") && (
                                <p className="mt-1 max-w-xs truncate text-[10px] text-rose-300">
                                  {job.error}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px] text-slate-200">
                              {job.requestedBy}
                            </td>
                            <td className="px-4 py-3 font-mono text-emerald-300">
                              ${(job.userPaidUsd || 0).toFixed(2)}
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-mono text-amber-200">
                                ${effectiveCost.toFixed(4)}
                                <span className="ml-1 text-[10px] text-slate-400">
                                  {typeof job.actualCostUsd === "number" ? "(actual)" : "(est)"}
                                </span>
                              </p>
                              <p className="text-[10px] text-slate-500">
                                {job.poolMode === "local"
                                  ? "Local · $0 cloud"
                                  : `Cloud Run · ${job.cpuCount} vCPU ${job.accelerator.toUpperCase()} · ${job.modelSize}`}
                              </p>
                              {typeof job.secPer1000Words === "number" && (
                                <p className="font-mono text-[10px] text-sky-300">
                                  {job.secPer1000Words.toFixed(1)}s / 1k words ({job.wordCount ?? 0} words)
                                </p>
                              )}
                            </td>
                            <td
                              className={`px-4 py-3 font-mono ${
                                margin >= 0 ? "text-emerald-300" : "text-rose-300"
                              }`}
                            >
                              {margin >= 0 ? "+" : "-"}${Math.abs(margin).toFixed(4)}
                            </td>
                            <td className="px-4 py-3 text-[11px] text-slate-400">
                              {new Date(job.updatedAt).toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB: Admin Log Viewer (Queue, Start Pool Shape, Scaling Events, Completion) */}
        {activeTab === "logs" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">
                  System &amp; Whisper Pool Log Viewer
                </h2>
                <p className="text-xs text-slate-400">
                  Unified timeline of queue additions, transcription starts (with pool shape:
                  nodes, vCPUs, RAM), Cloud Run scaling events, stale-job detections, and job
                  completions.
                </p>
              </div>
              <button
                type="button"
                onClick={loadLogs}
                disabled={loadingLogs}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingLogs ? "animate-spin" : ""}`} />
                Refresh Logs
              </button>
            </div>

            {/* Filters & Search */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "all", label: `All (${adminLogs.length})` },
                    {
                      id: "job",
                      label: `Queue & Jobs (${adminLogs.filter((l) => l.category === "job").length})`,
                    },
                    {
                      id: "pool_scaling",
                      label: `Pool Scaling (${adminLogs.filter((l) => l.category === "pool_scaling").length})`,
                    },
                    {
                      id: "benchmark",
                      label: `Benchmarks (${adminLogs.filter((l) => l.category === "benchmark").length})`,
                    },
                    {
                      id: "errors",
                      label: `Warnings/Errors (${
                        adminLogs.filter((l) => l.severity === "ERROR" || l.severity === "WARNING").length
                      })`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setLogFilter(f.id)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      logFilter === f.id
                        ? "bg-indigo-500 text-white"
                        : "border border-white/10 bg-white/5 text-slate-300 hover:text-white"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <input
                type="search"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Filter logs..."
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none sm:w-64"
              />
            </div>

            {/* Log Entries */}
            <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
              <div className="divide-y divide-white/10">
                {(() => {
                  const q = logSearch.trim().toLowerCase();
                  const filtered = adminLogs.filter((log) => {
                    if (logFilter === "job" && log.category !== "job") return false;
                    if (logFilter === "pool_scaling" && log.category !== "pool_scaling") return false;
                    if (logFilter === "benchmark" && log.category !== "benchmark") return false;
                    if (
                      logFilter === "errors" &&
                      log.severity !== "ERROR" &&
                      log.severity !== "WARNING"
                    ) {
                      return false;
                    }
                    if (
                      q &&
                      !`${log.eventType} ${log.message} ${log.podcastTitle || ""} ${
                        log.episodeTitle || ""
                      } ${log.requestedBy || ""}`
                        .toLowerCase()
                        .includes(q)
                    ) {
                      return false;
                    }
                    return true;
                  });

                  if (filtered.length === 0) {
                    return (
                      <p className="p-6 text-xs text-slate-400">
                        No matching log entries yet. Queue or transcribe an episode to see live job
                        and pool scaling events.
                      </p>
                    );
                  }

                  return filtered.map((log) => {
                    const badgeColor =
                      log.eventType === "job_completed"
                        ? "bg-emerald-500/20 text-emerald-200"
                        : log.eventType === "job_started" || log.eventType === "job_resumed"
                          ? "bg-indigo-500/20 text-indigo-200"
                          : log.eventType === "job_queued"
                            ? "bg-sky-500/20 text-sky-200"
                            : log.eventType === "job_stalled"
                              ? "bg-orange-500/25 text-orange-200"
                              : log.eventType === "job_failed"
                                ? "bg-rose-500/20 text-rose-200"
                                : log.eventType === "pool_scale_up"
                                  ? "bg-teal-500/20 text-teal-200"
                                  : log.eventType === "pool_scale_down"
                                    ? "bg-slate-500/25 text-slate-300"
                                    : log.eventType === "whisper_benchmark"
                                      ? "bg-amber-400/20 text-amber-200"
                                      : "bg-white/10 text-slate-300";

                    return (
                      <div key={log.id} className="space-y-1.5 px-4 py-3 hover:bg-white/[0.02]">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-mono text-slate-500">
                            {new Date(log.timestamp).toLocaleString()}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${badgeColor}`}
                          >
                            {log.eventType.replace(/_/g, " ")}
                          </span>
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-400">
                            {log.source === "cloud_run" ? "Cloud Run" : "Depthcasts"}
                          </span>
                          {log.requestedBy && (
                            <span className="font-mono text-[10px] text-slate-400">
                              user: {log.requestedBy}
                            </span>
                          )}
                        </div>

                        <p className="text-xs leading-relaxed text-slate-100">{log.message}</p>

                        {log.poolShape && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px]">
                            <span className="rounded-md border border-indigo-400/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-indigo-200">
                              Pool Shape: {log.poolShape.activeNodes}/{log.poolShape.maxNodes} nodes
                              (min {log.poolShape.minNodes}) · {log.poolShape.cpuCount} vCPU ·{" "}
                              {log.poolShape.memoryGi} GiB · {log.poolShape.accelerator.toUpperCase()}{" "}
                              · {log.poolShape.modelSize} ({log.poolShape.region})
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  });
                })()}
              </div>
            </section>
          </div>
        )}

        {/* TAB 1: Firestore Metadata & GCS Transcripts */}
        {activeTab === "storage" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-white">
                  Firestore Metadata &amp; GCS Transcripts
                </h2>
                <p className="text-xs text-slate-400">
                  Firestore stores episode metadata + GCS links; full transcript JSON lives in{" "}
                  <code className="text-indigo-300">gs://intellicast-transcripts-516918</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={loadStorage}
                disabled={loadingStorage}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingStorage ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            {/* Firestore Episodes Table */}
            <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-indigo-300 uppercase">
                  <Database className="h-4 w-4" />
                  Firestore `episodes` ({firestoreEpisodes.length})
                </span>
              </div>
              {firestoreEpisodes.length === 0 ? (
                <p className="p-5 text-xs text-slate-400">
                  No episode metadata documents saved in Firestore yet. Transcribe an episode in
                  Depthcasts to populate Firestore + GCS.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 bg-black/30 text-[11px] text-slate-400 uppercase">
                      <tr>
                        <th className="px-4 py-2.5">Podcast / Episode</th>
                        <th className="px-4 py-2.5">Title Hash (Key)</th>
                        <th className="px-4 py-2.5">Segments</th>
                        <th className="px-4 py-2.5">GCS Link</th>
                        <th className="px-4 py-2.5">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {firestoreEpisodes.map((ep) => (
                        <tr key={ep.titleHash} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-white">{ep.title}</p>
                            <p className="text-[11px] text-indigo-300">{ep.podcastTitle}</p>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-400">
                            {ep.titleHash.slice(0, 14)}…
                          </td>
                          <td className="px-4 py-3 text-slate-200">{ep.segmentCount}</td>
                          <td className="px-4 py-3 font-mono text-[11px] text-emerald-300">
                            {ep.gcsObjectPath}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => handlePreviewGcs(ep.gcsObjectPath)}
                              className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/20 px-2.5 py-1 text-[11px] font-semibold text-indigo-200 hover:bg-indigo-500/30"
                            >
                              <Eye className="h-3 w-3" />
                              Inspect
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* GCS Transcript Objects Table */}
            <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-emerald-300 uppercase">
                  <HardDrive className="h-4 w-4" />
                  Google Cloud Storage Objects ({gcsTranscripts.length})
                </span>
              </div>
              {gcsTranscripts.length === 0 ? (
                <p className="p-5 text-xs text-slate-400">
                  No transcript files in GCS bucket yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 bg-black/30 text-[11px] text-slate-400 uppercase">
                      <tr>
                        <th className="px-4 py-2.5">Object Path</th>
                        <th className="px-4 py-2.5">Size</th>
                        <th className="px-4 py-2.5">Updated</th>
                        <th className="px-4 py-2.5">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {gcsTranscripts.map((obj) => (
                        <tr key={obj.name} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-200">
                            {obj.gcsUri}
                          </td>
                          <td className="px-4 py-3 text-slate-300">
                            {(obj.sizeBytes / 1024).toFixed(1)} KB
                          </td>
                          <td className="px-4 py-3 text-slate-400">
                            {obj.updated ? new Date(obj.updated).toLocaleString() : "—"}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => handlePreviewGcs(obj.name)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/30"
                            >
                              <Eye className="h-3 w-3" />
                              View JSON
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: User Provisioning (Firestore `users`) */}
        {activeTab === "users" && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <h2 className="text-sm font-bold text-white">Provision New User (Google OAuth)</h2>
              <p className="mt-1 text-xs text-slate-400">
                Users authenticate via Google OAuth and are authorized against the Firestore{" "}
                <code>users</code> collection. Users with <code>level = &quot;admin&quot;</code> can
                access this admin console.
              </p>

              <form
                onSubmit={handleProvisionUser}
                className="mt-4 grid gap-3 sm:grid-cols-[1.5fr_1fr_140px_auto]"
              >
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="user@gmail.com"
                  className="rounded-xl border border-white/10 bg-black/40 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
                />
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Display name (optional)"
                  className="rounded-xl border border-white/10 bg-black/40 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
                />
                <select
                  value={newLevel}
                  onChange={(e) => setNewLevel(e.target.value as UserLevel)}
                  className="rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                >
                  <option value="user" className="bg-[#0d1017]">user</option>
                  <option value="admin" className="bg-[#0d1017]">admin</option>
                </select>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
                >
                  {savingUser ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Add User
                </button>
              </form>

              {userNotice && (
                <p className="mt-3 text-xs text-indigo-300">{userNotice}</p>
              )}
            </section>

            <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-indigo-300 uppercase">
                  <Users className="h-4 w-4" />
                  Authorized Users ({users.length})
                </span>
                {loadingUsers && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
              </div>

              <div className="divide-y divide-white/10">
                {users.map((u) => (
                  <div
                    key={u.email}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-white">
                        {u.email}{" "}
                        {u.name && <span className="font-normal text-slate-400">({u.name})</span>}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Added {new Date(u.createdAt).toLocaleDateString()}
                        {u.addedBy ? ` by ${u.addedBy}` : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          u.level === "admin"
                            ? "bg-amber-400/20 text-amber-200"
                            : "bg-white/10 text-slate-300"
                        }`}
                      >
                        {u.level}
                      </span>

                      <button
                        type="button"
                        disabled={u.email === user.email || deletingEmail === u.email}
                        onClick={() => handleToggleUserLevel(u)}
                        className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10 disabled:opacity-40"
                      >
                        Make {u.level === "admin" ? "user" : "admin"}
                      </button>

                      {confirmDeleteEmail === u.email ? (
                        <div className="flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2 py-1">
                          <span className="text-[11px] font-medium text-rose-100">
                            Purge profile, queue &amp; history?
                          </span>
                          <button
                            type="button"
                            disabled={deletingEmail === u.email}
                            onClick={() => handleDeleteUser(u.email)}
                            className="inline-flex items-center gap-1 rounded-md bg-rose-500 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-rose-400 disabled:opacity-50"
                          >
                            {deletingEmail === u.email ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Trash2 className="h-3 w-3" />
                            )}
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            disabled={deletingEmail === u.email}
                            onClick={() => setConfirmDeleteEmail(null)}
                            className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-white/20"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={u.email === user.email || deletingEmail === u.email}
                          onClick={() => setConfirmDeleteEmail(u.email)}
                          aria-label={`Delete ${u.email}`}
                          title="Permanently delete user, profile, queue, listening history, and bookmarks"
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* TAB 3: Whisper Pool Configuration */}
        {activeTab === "whisper" && (
          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-white">Whisper Transcription Pool</h2>
                <p className="mt-1 text-xs text-slate-400">
                  Choose whether Depthcasts transcribes via a local Whisper container or GCP Cloud
                  Run, and configure CPU vs GPU acceleration.
                </p>
              </div>
              {loadingWhisper && <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />}
            </div>

            {savedWhisperConfig && (
              <div className="mt-4 rounded-xl border border-indigo-400/30 bg-indigo-500/10 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold tracking-wider text-indigo-200 uppercase">
                    Current Active Configuration
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Updated {new Date(savedWhisperConfig.updatedAt).toLocaleString()}
                    {savedWhisperConfig.updatedBy ? ` by ${savedWhisperConfig.updatedBy}` : ""}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase">Target</p>
                    <p className="mt-0.5 font-semibold text-white">
                      {savedWhisperConfig.mode === "cloud_run" ? "Cloud Run" : "Local Host"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase">Accelerator</p>
                    <p className="mt-0.5 font-semibold text-white">
                      {savedWhisperConfig.accelerator === "gpu"
                        ? `GPU (${savedWhisperConfig.gpuType})`
                        : "CPU (INT8)"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase">Model</p>
                    <p className="mt-0.5 font-mono font-semibold text-indigo-200">
                      {savedWhisperConfig.modelSize}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase">Compute</p>
                    <p className="mt-0.5 font-mono text-white">
                      {savedWhisperConfig.cpuCount} vCPU · {savedWhisperConfig.memoryGi} GiB
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase">Pool Size (Min / Max)</p>
                    <p className="mt-0.5 font-mono font-semibold text-emerald-300">
                      {savedWhisperConfig.minInstances ?? 0} / {savedWhisperConfig.maxInstances}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase">Region</p>
                    <p className="mt-0.5 font-mono text-white">
                      {savedWhisperConfig.mode === "cloud_run"
                        ? savedWhisperConfig.cloudRunRegion
                        : "localhost"}
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="truncate font-mono text-[11px] text-slate-300">
                    Active endpoint:{" "}
                    <span className="text-emerald-300">
                      {savedWhisperConfig.mode === "cloud_run"
                        ? savedWhisperConfig.cloudRunUrl
                        : savedWhisperConfig.localUrl}
                    </span>
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={releaseCloudRunPool}
                      disabled={releasingPool}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-medium text-rose-100 transition hover:bg-rose-500/30 disabled:opacity-50"
                    >
                      {releasingPool ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Zap className="h-3.5 w-3.5" />
                      )}
                      {releasingPool ? "Releasing..." : "Release Cloud Run Pool"}
                    </button>
                    <button
                      type="button"
                      onClick={pingLiveWhisperHealth}
                      disabled={pingingHealth}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/35 bg-indigo-500/20 px-2.5 py-1 text-[11px] font-medium text-indigo-100 transition hover:bg-indigo-500/30 disabled:opacity-50"
                    >
                      {pingingHealth ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      {pingingHealth ? "Pinging..." : "Ping Live Health"}
                    </button>
                  </div>
                </div>

                {releasePoolMessage && (
                  <p
                    className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                      releasePoolMessage.kind === "ok"
                        ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-200"
                        : "border-rose-500/35 bg-rose-500/10 text-rose-200"
                    }`}
                  >
                    {releasePoolMessage.text}
                  </p>
                )}

                {!liveWhisperHealth ? (
                  <p className="mt-2 text-[11px] text-slate-400">
                    Live health check is opt-in so viewing this tab won&apos;t wake a scaled-to-zero
                    Cloud Run GPU or reset its idle timer.
                  </p>
                ) : (
                  <div
                    className={`mt-3 rounded-lg border p-2.5 text-xs ${
                      !liveWhisperHealth.reachable
                        ? "border-rose-500/35 bg-rose-500/10 text-rose-200"
                        : liveWhisperHealth.accelerator &&
                            liveWhisperHealth.accelerator !== savedWhisperConfig.accelerator
                          ? "border-amber-400/45 bg-amber-500/15 text-amber-100"
                          : "border-emerald-400/35 bg-emerald-500/10 text-emerald-100"
                    }`}
                  >
                    {!liveWhisperHealth.reachable ? (
                      <span>
                        Live service unreachable ({liveWhisperHealth.error || "offline"}).
                      </span>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <strong>Verified Live Container ({liveWhisperHealth.revision}):</strong>{" "}
                          {liveWhisperHealth.accelerator === "gpu"
                            ? `GPU (${liveWhisperHealth.gpuType})`
                            : "CPU (INT8)"}{" "}
                          · {liveWhisperHealth.cpuCount} vCPU · {liveWhisperHealth.memoryGi} GiB ·{" "}
                          {liveWhisperHealth.modelSize}
                        </span>
                        {liveWhisperHealth.accelerator &&
                          liveWhisperHealth.accelerator !== savedWhisperConfig.accelerator && (
                            <span className="rounded bg-amber-400/25 px-2 py-0.5 text-[10px] font-bold text-amber-200 uppercase">
                              Mismatch — redeploy Cloud Run to apply{" "}
                              {savedWhisperConfig.accelerator.toUpperCase()}
                            </span>
                          )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {whisperConfig && (
              <form onSubmit={handleSaveWhisperConfig} className="mt-5 space-y-5">
                {/* Mode & Accelerator Toggle Cards */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-white/10 bg-black/30 p-4">
                    <label className="block text-xs font-semibold text-slate-300 uppercase">
                      Execution Target
                    </label>
                    <div className="mt-2.5 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setWhisperConfig({ ...whisperConfig, mode: "cloud_run" })}
                        className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition ${
                          whisperConfig.mode === "cloud_run"
                            ? "border-indigo-400 bg-indigo-500/20 text-white"
                            : "border-white/10 bg-white/5 text-slate-400 hover:text-white"
                        }`}
                      >
                        <Cloud className="h-4 w-4" />
                        Cloud Run
                      </button>
                      <button
                        type="button"
                        onClick={() => setWhisperConfig({ ...whisperConfig, mode: "local" })}
                        className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition ${
                          whisperConfig.mode === "local"
                            ? "border-indigo-400 bg-indigo-500/20 text-white"
                            : "border-white/10 bg-white/5 text-slate-400 hover:text-white"
                        }`}
                      >
                        <Laptop className="h-4 w-4" />
                        Local Host
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-black/30 p-4">
                    <label className="block text-xs font-semibold text-slate-300 uppercase">
                      Compute Accelerator
                    </label>
                    <div className="mt-2.5 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setWhisperConfig({ ...whisperConfig, accelerator: "cpu" })}
                        className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition ${
                          whisperConfig.accelerator === "cpu"
                            ? "border-emerald-400 bg-emerald-500/20 text-white"
                            : "border-white/10 bg-white/5 text-slate-400 hover:text-white"
                        }`}
                      >
                        <Cpu className="h-4 w-4" />
                        CPU (INT8)
                      </button>
                      <button
                        type="button"
                        onClick={() => setWhisperConfig({ ...whisperConfig, accelerator: "gpu" })}
                        className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition ${
                          whisperConfig.accelerator === "gpu"
                            ? "border-amber-400 bg-amber-500/20 text-white"
                            : "border-white/10 bg-white/5 text-slate-400 hover:text-white"
                        }`}
                      >
                        <Zap className="h-4 w-4" />
                        GPU (CUDA)
                      </button>
                    </div>
                  </div>
                </div>

                {/* Endpoint & Sizing Fields */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs text-slate-400">Cloud Run Service URL</label>
                    <input
                      type="url"
                      value={whisperConfig.cloudRunUrl}
                      onChange={(e) =>
                        setWhisperConfig({ ...whisperConfig, cloudRunUrl: e.target.value })
                      }
                      className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-400">Local Whisper URL</label>
                    <input
                      type="url"
                      value={whisperConfig.localUrl}
                      onChange={(e) =>
                        setWhisperConfig({ ...whisperConfig, localUrl: e.target.value })
                      }
                      className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs text-slate-400">Whisper Model</label>
                    <select
                      value={whisperConfig.modelSize}
                      onChange={(e) =>
                        setWhisperConfig({
                          ...whisperConfig,
                          modelSize: e.target.value as WhisperPoolConfig["modelSize"],
                        })
                      }
                      className="w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                    >
                      <option value="tiny.en" className="bg-[#0d1017]">tiny.en (fastest)</option>
                      <option value="base.en" className="bg-[#0d1017]">base.en (balanced)</option>
                      <option value="small.en" className="bg-[#0d1017]">small.en (higher accuracy)</option>
                      <option value="medium.en" className="bg-[#0d1017]">medium.en (best CPU/GPU)</option>
                      <option value="large-v3" className="bg-[#0d1017]">large-v3 (GPU recommended)</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs text-slate-400">Cloud Run Region</label>
                    <input
                      type="text"
                      value={whisperConfig.cloudRunRegion}
                      onChange={(e) =>
                        setWhisperConfig({ ...whisperConfig, cloudRunRegion: e.target.value })
                      }
                      className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs text-slate-400">vCPUs</label>
                    <input
                      type="number"
                      min={1}
                      max={32}
                      value={whisperConfig.cpuCount}
                      onChange={(e) =>
                        setWhisperConfig({ ...whisperConfig, cpuCount: Number(e.target.value) })
                      }
                      className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs text-slate-400">Memory (GiB)</label>
                    <input
                      type="number"
                      min={2}
                      max={128}
                      value={whisperConfig.memoryGi}
                      onChange={(e) =>
                        setWhisperConfig({ ...whisperConfig, memoryGi: Number(e.target.value) })
                      }
                      className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs text-slate-400">
                      Min Pool Instances (default 0 — scale to zero)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={whisperConfig.minInstances ?? 0}
                      onChange={(e) =>
                        setWhisperConfig({
                          ...whisperConfig,
                          minInstances: Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs text-slate-400">Max Pool Instances</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={whisperConfig.maxInstances}
                      onChange={(e) =>
                        setWhisperConfig({ ...whisperConfig, maxInstances: Number(e.target.value) })
                      }
                      className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                    />
                  </div>

                  {whisperConfig.accelerator === "gpu" && (
                    <>
                      <div>
                        <label className="mb-1 block text-xs text-slate-400">GPU Type</label>
                        <select
                          value={whisperConfig.gpuType}
                          onChange={(e) => {
                            const nextGpu = e.target.value;
                            if (nextGpu === "nvidia-rtx-pro-6000") {
                              setWhisperConfig({
                                ...whisperConfig,
                                gpuType: nextGpu,
                                gpuCount: 0.5,
                                cpuCount: Math.max(10, Math.min(16, whisperConfig.cpuCount < 10 ? 10 : whisperConfig.cpuCount)),
                                memoryGi: Math.max(40, whisperConfig.memoryGi),
                              });
                            } else if (nextGpu === "nvidia-l4") {
                              setWhisperConfig({
                                ...whisperConfig,
                                gpuType: nextGpu,
                                gpuCount: 1,
                                cpuCount: 4,
                                memoryGi: 16,
                              });
                            } else {
                              setWhisperConfig({
                                ...whisperConfig,
                                gpuType: nextGpu,
                                gpuCount: 1,
                              });
                            }
                          }}
                          className="w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                        >
                          <option value="nvidia-l4" className="bg-[#0d1017]">
                            NVIDIA L4 (24 GB VRAM)
                          </option>
                          <option value="nvidia-rtx-pro-6000" className="bg-[#0d1017]">
                            NVIDIA RTX PRO 6000 (48 GB @ 0.5× / 96 GB @ 1×)
                          </option>
                          <option value="apple-m5-max-40core" className="bg-[#0d1017]">
                            Apple M5 Max 40-Core Metal (Local)
                          </option>
                        </select>
                      </div>

                      {whisperConfig.gpuType === "nvidia-rtx-pro-6000" && (
                        <div>
                          <label className="mb-1 block text-xs text-slate-400">
                            GPU Slice (--gpu)
                          </label>
                          <select
                            value={String(whisperConfig.gpuCount ?? 0.5)}
                            onChange={(e) => {
                              const count = Number(e.target.value);
                              setWhisperConfig({
                                ...whisperConfig,
                                gpuCount: count,
                                cpuCount: count === 0.5 ? 10 : 16,
                                memoryGi: count === 0.5 ? 40 : 64,
                              });
                            }}
                            className="w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                          >
                            <option value="0.5" className="bg-[#0d1017]">
                              0.5× GPU (48 GB VRAM · 10–16 vCPU · ≥40 GiB RAM)
                            </option>
                            <option value="1" className="bg-[#0d1017]">
                              1.0× GPU (96 GB VRAM · 16 vCPU · 64 GiB RAM)
                            </option>
                          </select>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Live Cost-per-Minute Decision Matrix */}
                {(() => {
                  const VCPU_PER_MIN = 0.000024 * 60;
                  const MEM_PER_MIN = 0.0000025 * 60;
                  const L4_PER_MIN = 0.0001867 * 60;
                  const RTX6000_PER_MIN = 0.00036522 * 60;

                  const calcPerMin = (
                    mode: "local" | "cloud_run",
                    acc: "cpu" | "gpu",
                    gpuType: string,
                    gpuCount: number,
                    cpu: number,
                    mem: number
                  ) => {
                    if (mode === "local") return 0;
                    const gpuMin =
                      acc === "gpu"
                        ? gpuCount *
                          (gpuType === "nvidia-rtx-pro-6000" ? RTX6000_PER_MIN : L4_PER_MIN)
                        : 0;
                    return cpu * VCPU_PER_MIN + mem * MEM_PER_MIN + gpuMin;
                  };

                  const currentPerMin = calcPerMin(
                    whisperConfig.mode,
                    whisperConfig.accelerator,
                    whisperConfig.gpuType,
                    whisperConfig.gpuCount ?? (whisperConfig.gpuType === "nvidia-rtx-pro-6000" ? 0.5 : 1),
                    whisperConfig.cpuCount,
                    whisperConfig.memoryGi
                  );

                  const options = [
                    {
                      label: "Local Mac (M5 Max GPU)",
                      spec: "40-core Metal · 48 GiB",
                      perMin: 0,
                      est1HrPodcast: "$0.00",
                    },
                    {
                      label: "Cloud Run CPU",
                      spec: "8 vCPU · 8 GiB",
                      perMin: calcPerMin("cloud_run", "cpu", "none", 0, 8, 8),
                      est1HrPodcast: "~$0.048 (~3.8 min)",
                    },
                    {
                      label: "Cloud Run L4 (1×)",
                      spec: "24 GB VRAM · 4 vCPU · 16 GiB",
                      perMin: calcPerMin("cloud_run", "gpu", "nvidia-l4", 1, 4, 16),
                      est1HrPodcast: "~$0.019 (~1.0 min)",
                    },
                    {
                      label: "Cloud Run RTX PRO 6000 (0.5×)",
                      spec: "48 GB VRAM · 10 vCPU · 40 GiB",
                      perMin: calcPerMin("cloud_run", "gpu", "nvidia-rtx-pro-6000", 0.5, 10, 40),
                      est1HrPodcast: "~$0.018 (~0.6 min)",
                    },
                  ];

                  return (
                    <div className="rounded-xl border border-white/10 bg-black/40 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold tracking-wider text-amber-300 uppercase">
                          Cost per Active Minute Comparison (us-central1, min-instances=0)
                        </span>
                        <span className="rounded-full bg-indigo-500/20 px-2.5 py-0.5 font-mono text-xs font-semibold text-indigo-200">
                          Selected: ${currentPerMin.toFixed(4)} / min (${(currentPerMin * 60).toFixed(2)} / hr)
                        </span>
                      </div>

                      <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                        {options.map((opt) => (
                          <div
                            key={opt.label}
                            className="rounded-xl border border-white/10 bg-white/[0.03] p-3"
                          >
                            <p className="text-xs font-semibold text-white">{opt.label}</p>
                            <p className="text-[10px] text-slate-400">{opt.spec}</p>
                            <p className="mt-1.5 font-mono text-sm font-bold text-emerald-300">
                              ${opt.perMin.toFixed(4)}{" "}
                              <span className="text-[10px] font-normal text-slate-400">/ min</span>
                            </p>
                            <p className="mt-0.5 text-[10px] text-slate-400">
                              1h podcast: <span className="text-slate-200">{opt.est1HrPodcast}</span>
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Generated Cloud Run deploy command reference */}
                {whisperConfig.mode === "cloud_run" && (
                  <div className="rounded-xl border border-white/10 bg-black/50 p-3.5">
                    <p className="text-[11px] font-semibold text-slate-400 uppercase">
                      Equivalent Cloud Run Deploy Command
                    </p>
                    <pre className="mt-1.5 overflow-x-auto font-mono text-[11px] text-emerald-300">
{`gcloud run deploy intellicast-whisper-gpu --source=services/whisper-gpu \\
  --project=intellicast-516918 --region=${whisperConfig.cloudRunRegion} \\
  --no-allow-unauthenticated --cpu=${whisperConfig.cpuCount} --memory=${whisperConfig.memoryGi}Gi \\
  --min-instances=${whisperConfig.minInstances ?? 0} --max-instances=${whisperConfig.maxInstances} --concurrency=1${
  whisperConfig.accelerator === "gpu"
    ? ` \\\n  --gpu=${whisperConfig.gpuCount ?? (whisperConfig.gpuType === "nvidia-rtx-pro-6000" ? 0.5 : 1)} --gpu-type=${whisperConfig.gpuType} --no-gpu-zonal-redundancy`
    : ""
}`}
                    </pre>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={savingWhisper}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
                  >
                    {savingWhisper ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    Save Whisper Pool Config
                  </button>
                  {whisperNotice && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      {whisperNotice}
                    </span>
                  )}
                </div>
              </form>
            )}
          </section>
        )}
        {/* TAB 4: Voice Selection Setup */}
        {activeTab === "voices" && (
          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-white">Voice Selection Setup</h2>
                <p className="mt-1 text-xs text-slate-400">
                  Configure the default TTS provider, default voice, speaking rate, and which
                  Google Cloud Chirp 3: HD voices are enabled for listeners.
                </p>
              </div>
              {loadingVoice && <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />}
            </div>

            {voiceConfig && (
              <form onSubmit={handleSaveVoiceConfig} className="mt-5 space-y-5">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs text-slate-400">TTS Provider</label>
                    <select
                      value={voiceConfig.provider}
                      onChange={(e) =>
                        setVoiceConfig({
                          ...voiceConfig,
                          provider: e.target.value as VoiceSetupConfig["provider"],
                        })
                      }
                      className="w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                    >
                      <option value="elevenlabs" className="bg-[#0d1017]">
                        ElevenLabs (Flash v2.5 · Gemini Brain)
                      </option>
                      <option value="google_cloud_tts" className="bg-[#0d1017]">
                        Google Cloud TTS (Chirp 3: HD)
                      </option>
                      <option value="browser" className="bg-[#0d1017]">
                        Browser Speech Synthesis
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs text-slate-400">Default Voice</label>
                    <select
                      value={voiceConfig.defaultVoiceId}
                      onChange={(e) =>
                        setVoiceConfig({ ...voiceConfig, defaultVoiceId: e.target.value })
                      }
                      className="w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                    >
                      {CLOUD_TTS_VOICES.map((v) => (
                        <option key={v.id} value={v.id} className="bg-[#0d1017]">
                          {v.name} ({v.accent} · {v.gender})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-400">
                      <span>Default Speaking Rate</span>
                      <span className="font-mono text-indigo-300">
                        {voiceConfig.defaultSpeakingRate.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.75}
                      max={1.5}
                      step={0.05}
                      value={voiceConfig.defaultSpeakingRate}
                      onChange={(e) =>
                        setVoiceConfig({
                          ...voiceConfig,
                          defaultSpeakingRate: Number(e.target.value),
                        })
                      }
                      className="mt-2 w-full accent-indigo-500"
                    />
                  </div>
                </div>

                {/* ElevenLabs Voice Selection Panel */}
                {voiceConfig.provider === "elevenlabs" && (
                  <div className="rounded-2xl border border-indigo-400/30 bg-indigo-500/10 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-indigo-200 uppercase">
                          ElevenLabs Voice Selection (Global for Web &amp; Android)
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-300">
                          Gemini handles all full-transcript insights; ElevenLabs synthesizes the
                          spoken voice.
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          elevenLabsConfigured
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-rose-500/20 text-rose-300"
                        }`}
                      >
                        {elevenLabsConfigured ? "API Key Configured" : "ELEVENLABS_API_KEY Missing"}
                      </span>
                    </div>

                    <div className="mt-4 grid gap-4 sm:grid-cols-3">
                      {elevenLabsVoices.length > 0 && (
                        <div>
                          <label className="mb-1 block text-xs text-slate-300">
                            Account Voices ({elevenLabsVoices.length})
                          </label>
                          <select
                            value={voiceConfig.elevenLabsVoiceId || ""}
                            onChange={(e) =>
                              setVoiceConfig({
                                ...voiceConfig,
                                elevenLabsVoiceId: e.target.value,
                              })
                            }
                            className="w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                          >
                            {!elevenLabsVoices.some(
                              (v) => v.voiceId === voiceConfig.elevenLabsVoiceId
                            ) &&
                              voiceConfig.elevenLabsVoiceId && (
                                <option value={voiceConfig.elevenLabsVoiceId} className="bg-[#0d1017]">
                                  Custom ({voiceConfig.elevenLabsVoiceId})
                                </option>
                              )}
                            {elevenLabsVoices.map((v) => (
                              <option key={v.voiceId} value={v.voiceId} className="bg-[#0d1017]">
                                {v.name} {v.category ? `(${v.category})` : ""}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div>
                        <label className="mb-1 block text-xs text-slate-300">
                          ElevenLabs Voice ID
                        </label>
                        <input
                          type="text"
                          value={voiceConfig.elevenLabsVoiceId || ""}
                          onChange={(e) =>
                            setVoiceConfig({
                              ...voiceConfig,
                              elevenLabsVoiceId: e.target.value,
                            })
                          }
                          placeholder="mpPrE1ME25aX3XKAfjCD"
                          className="w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 font-mono text-xs text-white focus:border-indigo-400 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs text-slate-300">
                          ElevenLabs Model
                        </label>
                        <select
                          value={voiceConfig.elevenLabsModelId || "eleven_flash_v2_5"}
                          onChange={(e) =>
                            setVoiceConfig({
                              ...voiceConfig,
                              elevenLabsModelId: e.target.value,
                            })
                          }
                          className="w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                        >
                          <option value="eleven_flash_v2_5" className="bg-[#0d1017]">
                            eleven_flash_v2_5 (Fastest ~75ms)
                          </option>
                          <option value="eleven_turbo_v2_5" className="bg-[#0d1017]">
                            eleven_turbo_v2_5 (Balanced)
                          </option>
                          <option value="eleven_multilingual_v2" className="bg-[#0d1017]">
                            eleven_multilingual_v2 (Highest Expressiveness)
                          </option>
                        </select>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          handlePreviewCloudVoice(
                            `elevenlabs:${voiceConfig.elevenLabsVoiceId || "mpPrE1ME25aX3XKAfjCD"}`
                          )
                        }
                        className="inline-flex items-center gap-2 rounded-xl border border-indigo-400/40 bg-indigo-500/20 px-3.5 py-2 text-xs font-semibold text-indigo-100 transition hover:bg-indigo-500/35"
                      >
                        {loadingPreviewVoiceId ===
                        `elevenlabs:${voiceConfig.elevenLabsVoiceId || "mpPrE1ME25aX3XKAfjCD"}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : previewingVoiceId ===
                          `elevenlabs:${voiceConfig.elevenLabsVoiceId || "mpPrE1ME25aX3XKAfjCD"}` ? (
                          <Square className="h-3.5 w-3.5 fill-current" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" />
                        )}
                        Preview ElevenLabs Voice
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <div className="mb-2.5 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-300 uppercase">
                      Enabled Chirp 3: HD Voices ({voiceConfig.enabledVoiceIds.length} /{" "}
                      {CLOUD_TTS_VOICES.length})
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setVoiceConfig({
                          ...voiceConfig,
                          enabledVoiceIds:
                            voiceConfig.enabledVoiceIds.length === CLOUD_TTS_VOICES.length
                              ? [voiceConfig.defaultVoiceId]
                              : CLOUD_TTS_VOICES.map((v) => v.id),
                        })
                      }
                      className="text-xs text-indigo-300 hover:text-indigo-200"
                    >
                      {voiceConfig.enabledVoiceIds.length === CLOUD_TTS_VOICES.length
                        ? "Keep Default Only"
                        : "Enable All"}
                    </button>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {CLOUD_TTS_VOICES.map((v) => {
                      const enabled = voiceConfig.enabledVoiceIds.includes(v.id);
                      const isDefault = voiceConfig.defaultVoiceId === v.id;
                      const isLoading = loadingPreviewVoiceId === v.id;
                      const isPlaying = previewingVoiceId === v.id;

                      return (
                        <div
                          key={v.id}
                          className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition ${
                            enabled
                              ? "border-indigo-400/40 bg-indigo-500/10"
                              : "border-white/10 bg-black/30 opacity-60"
                          }`}
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={enabled}
                              onChange={(e) => {
                                const nextIds = e.target.checked
                                  ? [...voiceConfig.enabledVoiceIds, v.id]
                                  : voiceConfig.enabledVoiceIds.filter((id) => id !== v.id);
                                setVoiceConfig({
                                  ...voiceConfig,
                                  enabledVoiceIds: nextIds.length > 0 ? nextIds : [v.id],
                                });
                              }}
                              className="mt-1 h-4 w-4 accent-indigo-500"
                            />
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
                                <span>{v.name}</span>
                                <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-normal text-slate-300">
                                  {v.gender}
                                </span>
                                {isDefault && (
                                  <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                                    Default
                                  </span>
                                )}
                              </p>
                              <p className="truncate text-[11px] text-slate-400">{v.style}</p>
                            </div>
                          </label>

                          <button
                            type="button"
                            onClick={() => handlePreviewCloudVoice(v.id)}
                            aria-label={`Preview ${v.name}`}
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${
                              isPlaying
                                ? "bg-rose-500/25 text-rose-200"
                                : "bg-white/10 text-slate-200 hover:bg-indigo-500 hover:text-white"
                            }`}
                          >
                            {isLoading ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : isPlaying ? (
                              <Square className="h-3 w-3 fill-current" />
                            ) : (
                              <Volume2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={savingVoice}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
                  >
                    {savingVoice ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    Save Voice Setup
                  </button>
                  {voiceNotice && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      {voiceNotice}
                    </span>
                  )}
                </div>
              </form>
            )}
          </section>
        )}
      </main>

      {/* Whisper Job Live Inspector Modal */}
      {selectedJob && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setSelectedJob(null)}
        >
          <div
            className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e121b] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-wider text-indigo-300 uppercase">
                  {selectedJob.podcastTitle}
                </p>
                <h3 className="mt-0.5 text-base font-bold text-white">
                  {selectedJob.episodeTitle}
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Requested by <span className="font-mono text-slate-200">{selectedJob.requestedBy}</span>
                  {selectedJob.durationSec > 0
                    ? ` · Audio ${formatDurationSec(selectedJob.durationSec)}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedJob(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {/* Live Status & Progress */}
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                      selectedJob.status === "completed"
                        ? "bg-emerald-500/20 text-emerald-200"
                        : selectedJob.status === "transcribing"
                          ? "bg-indigo-500/20 text-indigo-200"
                          : selectedJob.status === "queued"
                            ? "bg-amber-400/20 text-amber-200"
                            : selectedJob.status === "failed"
                              ? "bg-rose-500/20 text-rose-200"
                              : "bg-white/10 text-slate-400"
                    }`}
                  >
                    {selectedJob.status === "transcribing" && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    {selectedJob.status.toUpperCase()}
                  </span>
                  <span className="font-mono text-sm font-bold text-indigo-300">
                    {selectedJob.progressPct}%
                  </span>
                </div>

                <p className="mt-2.5 text-xs text-slate-200">
                  {selectedJob.statusMessage || "Waiting for status update..."}
                </p>

                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      selectedJob.status === "failed"
                        ? "bg-rose-500"
                        : selectedJob.status === "completed"
                          ? "bg-emerald-400"
                          : "bg-indigo-400"
                    }`}
                    style={{ width: `${Math.max(4, selectedJob.progressPct)}%` }}
                  />
                </div>

                {selectedJob.lastSegmentText && (
                  <div className="mt-3 rounded-lg border border-white/10 bg-black/40 p-2.5">
                    <p className="text-[10px] font-semibold text-indigo-300 uppercase">
                      Latest Transcribed Line
                      {typeof selectedJob.lastSegmentMs === "number"
                        ? ` (${formatTimeMs(selectedJob.lastSegmentMs)})`
                        : ""}
                    </p>
                    <p className="mt-0.5 text-xs italic text-slate-200">
                      &ldquo;{selectedJob.lastSegmentText}&rdquo;
                    </p>
                  </div>
                )}

                {selectedJob.error &&
                  (selectedJob.status === "failed" || selectedJob.status === "stalled") && (
                    <div className="mt-3 rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                      {selectedJob.error}
                    </div>
                  )}
              </div>

              {/* Compute & Cost Breakdown */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                  <p className="text-[10px] text-slate-400 uppercase">Instance</p>
                  <p className="mt-0.5 text-xs font-semibold text-white">
                    {selectedJob.poolMode === "local" ? "Local" : "Cloud Run"} ·{" "}
                    {selectedJob.accelerator.toUpperCase()}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {selectedJob.cpuCount} vCPU · {selectedJob.memoryGi} GiB · {selectedJob.modelSize}
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                  <p className="text-[10px] text-slate-400 uppercase">User Paid</p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-emerald-300">
                    ${(selectedJob.userPaidUsd || 0).toFixed(2)}
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                  <p className="text-[10px] text-slate-400 uppercase">Whisper Cost</p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-amber-200">
                    $
                    {(
                      typeof selectedJob.actualCostUsd === "number"
                        ? selectedJob.actualCostUsd
                        : selectedJob.estimatedCostUsd
                    ).toFixed(4)}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {typeof selectedJob.actualCostUsd === "number" ? "Actual" : "Estimated"}
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                  <p className="text-[10px] text-slate-400 uppercase">Speed</p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-sky-300">
                    {typeof selectedJob.secPer1000Words === "number"
                      ? `${selectedJob.secPer1000Words.toFixed(1)}s / 1k`
                      : selectedJob.segmentCount
                        ? `${selectedJob.segmentCount} segs`
                        : "—"}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {selectedJob.wordCount ? `${selectedJob.wordCount} words` : "In progress"}
                  </p>
                </div>
              </div>

              {/* Event Timeline */}
              <div>
                <h4 className="mb-2 text-xs font-semibold tracking-wider text-slate-400 uppercase">
                  Activity Timeline
                </h4>
                {selectedJob.events && selectedJob.events.length > 0 ? (
                  <div className="space-y-1.5 rounded-xl border border-white/10 bg-black/35 p-3">
                    {selectedJob.events.map((ev, i) => (
                      <div key={i} className="flex items-start gap-2.5 text-xs">
                        <span className="shrink-0 font-mono text-[10px] text-slate-500">
                          {new Date(ev.at).toLocaleTimeString()}
                        </span>
                        <span className="text-slate-200">{ev.message}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">No timeline events recorded yet.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* GCS JSON Preview Modal */}
      {(previewObject || loadingPreview) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e121b] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <span className="truncate font-mono text-xs text-emerald-300">
                {previewObject?.path || "Loading..."}
              </span>
              <button
                type="button"
                onClick={() => setPreviewObject(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-4">
              {loadingPreview ? (
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Fetching transcript from GCS...
                </div>
              ) : (
                <pre className="font-mono text-xs leading-relaxed text-slate-200">
                  {JSON.stringify(previewObject?.content, null, 2)}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

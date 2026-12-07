import { FieldValue, Firestore } from "@google-cloud/firestore";
import { getWhisperPoolConfig, WhisperPoolConfig } from "./admin-store";
import { logAdminEvent, PoolShapeSnapshot } from "./admin-logs";

const PROJECT_ID =
  process.env.GCP_PROJECT_ID?.trim() ||
  process.env.WHISPER_GCP_PROJECT?.trim() ||
  "intellicast-516918";

const COLLECTION = "transcription_jobs";
const STALE_THRESHOLD_MS = 3 * 60 * 1000; // 3 minutes without heartbeat => stalled

export type TranscriptionJobStatus =
  | "queued"
  | "transcribing"
  | "stalled"
  | "completed"
  | "failed"
  | "cancelled";

export interface TranscriptionJobEvent {
  at: string;
  message: string;
}

export interface TranscriptionJob {
  id: string;
  episodeId: string;
  podcastTitle: string;
  episodeTitle: string;
  durationSec: number;
  status: TranscriptionJobStatus;
  statusMessage?: string;
  progressPct: number;
  segmentCount?: number;
  lastSegmentText?: string;
  lastSegmentMs?: number;
  checkpointSec?: number;
  checkpointSegmentCount?: number;
  resumedFromSec?: number;
  poolShapeAtStart?: PoolShapeSnapshot;
  requestedBy: string;
  userPaidUsd: number;
  estimatedCostUsd: number;
  actualCostUsd?: number;
  processingSec?: number;
  wordCount?: number;
  secPer1000Words?: number;
  costPer1000WordsUsd?: number;
  poolMode: "cloud_run" | "local";
  accelerator: "cpu" | "gpu";
  modelSize: string;
  cpuCount: number;
  memoryGi: number;
  error?: string;
  events?: TranscriptionJobEvent[];
  createdAt: string;
  updatedAt: string;
}

// GCP Cloud Run us-central1 per-second rates (non-zonal redundancy)
const CLOUD_RUN_VCPU_PER_SEC = 0.000024;
const CLOUD_RUN_MEM_GIB_PER_SEC = 0.0000025;
const CLOUD_RUN_L4_GPU_PER_SEC = 0.0001867; // ~$0.672 / hr
const CLOUD_RUN_RTX_PRO_6000_PER_SEC = 0.00036522; // ~$1.315 / hr (0.5 slice = $0.00018261/s)

/**
 * Computes Cloud Run compute cost for a given processing duration and pool config.
 */
export function computeCloudRunCostUsd(
  processingSec: number,
  config: WhisperPoolConfig
): number {
  if (config.mode === "local" || processingSec <= 0) return 0;
  const cpuCost = processingSec * config.cpuCount * CLOUD_RUN_VCPU_PER_SEC;
  const memCost = processingSec * config.memoryGi * CLOUD_RUN_MEM_GIB_PER_SEC;
  let gpuCost = 0;
  if (config.accelerator === "gpu") {
    const gpuCount = typeof config.gpuCount === "number" ? config.gpuCount : 1;
    const ratePerGpuSec =
      config.gpuType === "nvidia-rtx-pro-6000"
        ? CLOUD_RUN_RTX_PRO_6000_PER_SEC
        : CLOUD_RUN_L4_GPU_PER_SEC;
    gpuCost = processingSec * gpuCount * ratePerGpuSec;
  }
  return Number((cpuCost + memCost + gpuCost).toFixed(5));
}

/**
 * Estimates Whisper processing seconds & Cloud Run cost from episode audio duration.
 */
export function estimateWhisperJobCost(
  durationSec: number,
  config: WhisperPoolConfig
): { estimatedProcessingSec: number; estimatedCostUsd: number } {
  const safeDuration = Math.max(60, durationSec || 1800); // default 30m if unknown

  if (config.mode === "local") {
    return { estimatedProcessingSec: Math.round(safeDuration / 10), estimatedCostUsd: 0 };
  }

  // Approximate realtime speed factors for faster-whisper INT8
  const modelSpeedFactor: Record<string, number> = {
    "tiny.en": 2.2,
    "base.en": 1.0,
    "small.en": 0.45,
    "medium.en": 0.22,
    "large-v3": 0.14,
  };
  const mFactor = modelSpeedFactor[config.modelSize] ?? 1.0;

  let realtimeMultiplier: number;
  if (config.accelerator === "gpu") {
    realtimeMultiplier = 80 * mFactor;
  } else {
    // 8 vCPU base.en ~ 18x realtime
    realtimeMultiplier = 18 * (config.cpuCount / 8) * mFactor;
  }

  const estimatedProcessingSec = Math.max(
    10,
    Math.round(safeDuration / Math.max(1, realtimeMultiplier))
  );
  const estimatedCostUsd = computeCloudRunCostUsd(estimatedProcessingSec, config);

  return { estimatedProcessingSec, estimatedCostUsd };
}

let db: Firestore | null = null;
function getDb(): Firestore {
  if (!db) {
    db = new Firestore({ projectId: PROJECT_ID, ignoreUndefinedProperties: true });
  }
  return db;
}

export async function upsertTranscriptionJob(params: {
  episodeId: string;
  podcastTitle: string;
  episodeTitle: string;
  durationSec?: number;
  status: TranscriptionJobStatus;
  statusMessage?: string;
  progressPct?: number;
  segmentCount?: number;
  lastSegmentText?: string;
  lastSegmentMs?: number;
  checkpointSec?: number;
  checkpointSegmentCount?: number;
  resumedFromSec?: number;
  poolShapeAtStart?: PoolShapeSnapshot;
  requestedBy?: string;
  userPaidUsd?: number;
  processingSec?: number;
  wordCount?: number;
  secPer1000Words?: number;
  costPer1000WordsUsd?: number;
  error?: string;
  appendEvent?: string;
}): Promise<TranscriptionJob> {
  const config = await getWhisperPoolConfig();
  const ref = getDb().collection(COLLECTION).doc(params.episodeId);
  const existingSnap = await ref.get();
  const existing = existingSnap.exists ? (existingSnap.data() as TranscriptionJob) : null;

  const durationSec = params.durationSec ?? existing?.durationSec ?? 0;
  const { estimatedCostUsd } = estimateWhisperJobCost(durationSec, config);
  const actualCostUsd =
    typeof params.processingSec === "number"
      ? computeCloudRunCostUsd(params.processingSec, config)
      : existing?.actualCostUsd;

  const now = new Date().toISOString();
  const prevEvents = Array.isArray(existing?.events) ? existing.events : [];
  const nextEvents = params.appendEvent
    ? [...prevEvents, { at: now, message: params.appendEvent }].slice(-30)
    : prevEvents;

  const job: TranscriptionJob = {
    id: params.episodeId,
    episodeId: params.episodeId,
    podcastTitle: params.podcastTitle || existing?.podcastTitle || "Unknown Podcast",
    episodeTitle: params.episodeTitle || existing?.episodeTitle || "Untitled Episode",
    durationSec,
    status: params.status,
    statusMessage: params.statusMessage ?? existing?.statusMessage,
    progressPct:
      typeof params.progressPct === "number"
        ? params.progressPct
        : existing?.progressPct ?? 0,
    segmentCount: params.segmentCount ?? existing?.segmentCount,
    lastSegmentText: params.lastSegmentText ?? existing?.lastSegmentText,
    lastSegmentMs: params.lastSegmentMs ?? existing?.lastSegmentMs,
    checkpointSec: params.checkpointSec ?? existing?.checkpointSec,
    checkpointSegmentCount:
      params.checkpointSegmentCount ?? existing?.checkpointSegmentCount,
    resumedFromSec: params.resumedFromSec ?? existing?.resumedFromSec,
    poolShapeAtStart: params.poolShapeAtStart ?? existing?.poolShapeAtStart,
    requestedBy: params.requestedBy || existing?.requestedBy || "barry.searle@gmail.com",
    userPaidUsd:
      typeof params.userPaidUsd === "number"
        ? params.userPaidUsd
        : existing?.userPaidUsd ?? 0,
    estimatedCostUsd,
    actualCostUsd,
    processingSec: params.processingSec ?? existing?.processingSec,
    wordCount: params.wordCount ?? existing?.wordCount,
    secPer1000Words: params.secPer1000Words ?? existing?.secPer1000Words,
    costPer1000WordsUsd: params.costPer1000WordsUsd ?? existing?.costPer1000WordsUsd,
    poolMode: config.mode,
    accelerator: config.accelerator,
    modelSize: config.modelSize,
    cpuCount: config.cpuCount,
    memoryGi: config.memoryGi,
    error: params.status === "failed" ? params.error : undefined,
    events: nextEvents,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  await ref.set(
    {
      ...job,
      ...(params.status !== "failed" ? { error: FieldValue.delete() } : {}),
    },
    { merge: true }
  );
  return job;
}

export async function getTranscriptionJob(episodeId: string): Promise<TranscriptionJob | null> {
  const snap = await getDb().collection(COLLECTION).doc(episodeId).get();
  if (!snap.exists) return null;
  return snap.data() as TranscriptionJob;
}

export async function listTranscriptionJobs(): Promise<TranscriptionJob[]> {
  try {
    const snap = await getDb().collection(COLLECTION).get();
    const jobs = snap.docs.map((d) => d.data() as TranscriptionJob);
    return jobs.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  } catch (err) {
    console.warn("[transcription-jobs] Failed to list jobs:", err);
    return [];
  }
}

/**
 * Automatically detects stale jobs stuck in `transcribing` with no heartbeat
 * for more than STALE_THRESHOLD_MS, marks them `stalled`, and logs a `job_stalled`
 * event so they can resume from their saved GCS checkpoint.
 */
export async function detectAndMarkStaleJobs(): Promise<TranscriptionJob[]> {
  const jobs = await listTranscriptionJobs();
  const nowMs = Date.now();
  const stalledNow: TranscriptionJob[] = [];

  for (const job of jobs) {
    if (job.status !== "transcribing") continue;
    const lastBeatMs = new Date(job.updatedAt || job.createdAt).getTime();
    if (!Number.isFinite(lastBeatMs)) continue;

    if (nowMs - lastBeatMs > STALE_THRESHOLD_MS) {
      const resumeSec =
        typeof job.checkpointSec === "number"
          ? job.checkpointSec
          : typeof job.lastSegmentMs === "number"
            ? Number((job.lastSegmentMs / 1000).toFixed(1))
            : 0;
      const msg =
        resumeSec > 0
          ? `Stale job detected (no heartbeat for ${Math.round(
              (nowMs - lastBeatMs) / 60000
            )}m). Checkpoint saved at ${Math.floor(resumeSec / 60)}:${String(
              Math.floor(resumeSec % 60)
            ).padStart(2, "0")} — ready to resume.`
          : `Stale job detected (no heartbeat for ${Math.round(
              (nowMs - lastBeatMs) / 60000
            )}m). Ready to resume.`;

      const updated = await upsertTranscriptionJob({
        episodeId: job.episodeId,
        podcastTitle: job.podcastTitle,
        episodeTitle: job.episodeTitle,
        status: "stalled",
        statusMessage: msg,
        checkpointSec: resumeSec > 0 ? resumeSec : job.checkpointSec,
        appendEvent: msg,
      });

      await logAdminEvent({
        category: "job",
        eventType: "job_stalled",
        severity: "WARNING",
        message: `${job.podcastTitle}: ${job.episodeTitle} — ${msg}`,
        episodeId: job.episodeId,
        podcastTitle: job.podcastTitle,
        episodeTitle: job.episodeTitle,
        requestedBy: job.requestedBy,
        details: {
          progressPct: job.progressPct,
          checkpointSec: resumeSec,
          lastHeartbeat: job.updatedAt,
        },
      });

      stalledNow.push(updated);
    }
  }

  return stalledNow;
}

export async function buildCurrentPoolShapeSnapshot(): Promise<PoolShapeSnapshot> {
  const config = await getWhisperPoolConfig();
  const jobs = await listTranscriptionJobs();
  const activeTranscribing = jobs.filter((j) => j.status === "transcribing").length;
  const activeNodes =
    config.mode === "local"
      ? 1
      : Math.min(
          config.maxInstances,
          Math.max(config.minInstances ?? 0, Math.ceil(Math.max(1, activeTranscribing) / Math.max(1, config.concurrency)))
        );

  return {
    mode: config.mode,
    accelerator: config.accelerator,
    modelSize: config.modelSize,
    activeNodes,
    minNodes: config.minInstances ?? 0,
    maxNodes: config.maxInstances,
    cpuCount: config.cpuCount,
    memoryGi: config.memoryGi,
    region: config.mode === "cloud_run" ? config.cloudRunRegion : "localhost",
  };
}

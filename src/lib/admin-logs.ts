import { Firestore } from "@google-cloud/firestore";

const PROJECT_ID =
  process.env.GCP_PROJECT_ID?.trim() ||
  process.env.WHISPER_GCP_PROJECT?.trim() ||
  "intellicast-516918";

const COLLECTION = "admin_logs";

export type AdminLogCategory = "job" | "pool_scaling" | "benchmark" | "system";

export type AdminLogEventType =
  | "job_queued"
  | "job_started"
  | "job_resumed"
  | "job_stalled"
  | "job_completed"
  | "job_failed"
  | "job_cancelled"
  | "pool_scale_up"
  | "pool_scale_down"
  | "pool_config_changed"
  | "whisper_benchmark";

export interface PoolShapeSnapshot {
  mode: "cloud_run" | "local";
  accelerator: "cpu" | "gpu";
  modelSize: string;
  activeNodes: number;
  minNodes: number;
  maxNodes: number;
  cpuCount: number;
  memoryGi: number;
  region: string;
}

export interface AdminLogEntry {
  id: string;
  timestamp: string;
  category: AdminLogCategory;
  eventType: AdminLogEventType;
  severity: "INFO" | "WARNING" | "ERROR";
  source: "intellicast" | "cloud_run";
  message: string;
  episodeId?: string;
  podcastTitle?: string;
  episodeTitle?: string;
  requestedBy?: string;
  poolShape?: PoolShapeSnapshot;
  details?: Record<string, unknown>;
}

let db: Firestore | null = null;
function getDb(): Firestore {
  if (!db) {
    db = new Firestore({ projectId: PROJECT_ID, ignoreUndefinedProperties: true });
  }
  return db;
}

export async function logAdminEvent(
  entry: Omit<AdminLogEntry, "id" | "timestamp" | "source"> & {
    timestamp?: string;
    source?: "intellicast" | "cloud_run";
  }
): Promise<AdminLogEntry> {
  const timestamp = entry.timestamp || new Date().toISOString();
  const ref = getDb().collection(COLLECTION).doc();
  const full: AdminLogEntry = {
    id: ref.id,
    timestamp,
    source: entry.source || "intellicast",
    category: entry.category,
    eventType: entry.eventType,
    severity: entry.severity,
    message: entry.message,
    episodeId: entry.episodeId,
    podcastTitle: entry.podcastTitle,
    episodeTitle: entry.episodeTitle,
    requestedBy: entry.requestedBy,
    poolShape: entry.poolShape,
    details: entry.details,
  };
  await ref.set(full).catch((err) => {
    console.warn("[admin-logs] Failed to write log entry:", err);
  });
  return full;
}

export async function listStoredAdminLogs(limit = 120): Promise<AdminLogEntry[]> {
  try {
    const snap = await getDb()
      .collection(COLLECTION)
      .orderBy("timestamp", "desc")
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as AdminLogEntry);
  } catch (err) {
    console.warn("[admin-logs] Failed to query admin_logs:", err);
    return [];
  }
}

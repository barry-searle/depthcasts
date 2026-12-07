import { execFile } from "child_process";
import { promisify } from "util";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { AdminLogEntry, listStoredAdminLogs } from "@/lib/admin-logs";
import { detectAndMarkStaleJobs } from "@/lib/transcription-jobs";

const execFileAsync = promisify(execFile);

const PROJECT_ID =
  process.env.GCP_PROJECT_ID?.trim() ||
  process.env.WHISPER_GCP_PROJECT?.trim() ||
  "intellicast-516918";

interface GcpLogItem {
  insertId?: string;
  timestamp?: string;
  severity?: string;
  textPayload?: string;
  jsonPayload?: {
    event?: string;
    message?: string;
    instanceConfig?: {
      mode?: "cloud_run" | "local";
      accelerator?: "cpu" | "gpu";
      modelSize?: string;
      cpuCount?: number;
      memoryGi?: number;
      region?: string;
      revision?: string;
    };
    metrics?: Record<string, unknown>;
  };
  resource?: {
    labels?: {
      revision_name?: string;
      location?: string;
    };
  };
}

/**
 * Fetches Cloud Run scaling events (`Starting new instance`, `Shutting down`)
 * and structured `whisper_benchmark` logs from Google Cloud Logging.
 */
async function fetchCloudRunLogs(): Promise<AdminLogEntry[]> {
  try {
    const filter = [
      'resource.type="cloud_run_revision"',
      'resource.labels.service_name="intellicast-whisper"',
      '(textPayload:"Starting new instance" OR textPayload:"Shutting down" OR jsonPayload.event="whisper_benchmark")',
    ].join(" AND ");

    const { stdout } = await execFileAsync(
      "gcloud",
      [
        "logging",
        "read",
        filter,
        `--project=${PROJECT_ID}`,
        "--limit=50",
        "--format=json",
      ],
      {
        timeout: 12_000,
        env: {
          ...process.env,
          CLOUDSDK_METRICS_ENVIRONMENT: `${
            process.env.CLOUDSDK_METRICS_ENVIRONMENT
              ? `${process.env.CLOUDSDK_METRICS_ENVIRONMENT} `
              : ""
          }datacloud.antigravity`,
        },
      }
    );

    const parsed = JSON.parse(stdout || "[]") as GcpLogItem[];
    const entries: AdminLogEntry[] = [];

    for (const item of parsed) {
      const ts = item.timestamp || new Date().toISOString();
      const rev = item.resource?.labels?.revision_name || "intellicast-whisper";
      const loc = item.resource?.labels?.location || "us-central1";

      if (item.jsonPayload?.event === "whisper_benchmark") {
        const cfg = item.jsonPayload.instanceConfig;
        entries.push({
          id: `gcp-${item.insertId || ts}`,
          timestamp: ts,
          category: "benchmark",
          eventType: "whisper_benchmark",
          severity: "INFO",
          source: "cloud_run",
          message: item.jsonPayload.message || "Whisper benchmark completed",
          poolShape: cfg
            ? {
                mode: "cloud_run",
                accelerator: cfg.accelerator || "cpu",
                modelSize: cfg.modelSize || "base.en",
                activeNodes: 1,
                minNodes: 0,
                maxNodes: 3,
                cpuCount: cfg.cpuCount || 8,
                memoryGi: cfg.memoryGi || 8,
                region: cfg.region || loc,
              }
            : undefined,
          details: item.jsonPayload.metrics,
        });
      } else if (item.textPayload?.includes("Starting new instance")) {
        entries.push({
          id: `gcp-${item.insertId || ts}`,
          timestamp: ts,
          category: "pool_scaling",
          eventType: "pool_scale_up",
          severity: "INFO",
          source: "cloud_run",
          message: `Cloud Run scaled UP (${rev} in ${loc}): ${item.textPayload}`,
          details: { revision: rev, location: loc },
        });
      } else if (item.textPayload?.includes("Shutting down")) {
        entries.push({
          id: `gcp-${item.insertId || ts}`,
          timestamp: ts,
          category: "pool_scaling",
          eventType: "pool_scale_down",
          severity: "INFO",
          source: "cloud_run",
          message: `Cloud Run scaled DOWN (${rev} in ${loc}): instance idle shutdown`,
          details: { revision: rev, location: loc },
        });
      }
    }

    return entries;
  } catch (err) {
    console.warn("[admin/logs] Cloud Logging fetch skipped:", err);
    return [];
  }
}

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  // Run stale-job check on demand so stalled jobs appear immediately in logs
  await detectAndMarkStaleJobs();

  const [storedLogs, cloudRunLogs] = await Promise.all([
    listStoredAdminLogs(120),
    fetchCloudRunLogs(),
  ]);

  const combined = [...storedLogs, ...cloudRunLogs].sort((a, b) =>
    (b.timestamp || "").localeCompare(a.timestamp || "")
  );

  return NextResponse.json({
    logs: combined.slice(0, 150),
    counts: {
      total: combined.length,
      jobs: combined.filter((l) => l.category === "job").length,
      scaling: combined.filter((l) => l.category === "pool_scaling").length,
      benchmarks: combined.filter((l) => l.category === "benchmark").length,
      errors: combined.filter((l) => l.severity === "ERROR" || l.severity === "WARNING").length,
    },
  });
}

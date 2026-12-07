import { execFile } from "child_process";
import { promisify } from "util";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getWhisperPoolConfig } from "@/lib/admin-store";
import { logAdminEvent } from "@/lib/admin-logs";

const execFileAsync = promisify(execFile);

const PROJECT_ID =
  process.env.GCP_PROJECT_ID?.trim() ||
  process.env.WHISPER_GCP_PROJECT?.trim() ||
  "intellicast-516918";

const SERVICE_NAME = process.env.WHISPER_CLOUD_RUN_SERVICE?.trim() || "intellicast-whisper";

function buildGcloudEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    CLOUDSDK_BILLING_QUOTA_PROJECT: PROJECT_ID,
    CLOUDSDK_METRICS_ENVIRONMENT: `${
      process.env.CLOUDSDK_METRICS_ENVIRONMENT
        ? `${process.env.CLOUDSDK_METRICS_ENVIRONMENT} `
        : ""
    }datacloud.antigravity`,
  };
}

/**
 * POST /api/admin/whisper-pool/release
 * Immediately terminates all warm Cloud Run GPU/CPU instances by switching
 * temporarily to --scaling=0, then restores --scaling=auto --min=0 so the
 * service stays at 0 instances ($0 idle cost) while remaining ready for future
 * requests.
 */
export async function POST(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  try {
    const config = await getWhisperPoolConfig();
    const region = config.cloudRunRegion || "us-central1";
    const maxInstances = Math.max(1, Math.min(20, config.maxInstances || 2));
    const env = buildGcloudEnv();

    // Step 1: Force manual scaling to 0 to immediately terminate warm instances
    await execFileAsync(
      "gcloud",
      [
        "beta",
        "run",
        "services",
        "update",
        SERVICE_NAME,
        `--project=${PROJECT_ID}`,
        `--region=${region}`,
        "--scaling=0",
        "--quiet",
      ],
      { timeout: 60_000, env }
    );

    // Step 2: Restore auto-scaling (min=0) without waking an instance
    await execFileAsync(
      "gcloud",
      [
        "beta",
        "run",
        "services",
        "update",
        SERVICE_NAME,
        `--project=${PROJECT_ID}`,
        `--region=${region}`,
        "--scaling=auto",
        "--min=0",
        `--max=${maxInstances}`,
        "--quiet",
      ],
      { timeout: 60_000, env }
    );

    const releasedAt = new Date().toISOString();

    await logAdminEvent({
      category: "pool_scaling",
      eventType: "pool_scale_down",
      severity: "INFO",
      message: `Manually released Cloud Run pool (${SERVICE_NAME} in ${region}) to 0 instances by ${admin.email} — auto-scaling restored (min 0 / max ${maxInstances}).`,
      requestedBy: admin.email,
      poolShape: {
        mode: "cloud_run",
        accelerator: config.accelerator,
        modelSize: config.modelSize,
        activeNodes: 0,
        minNodes: 0,
        maxNodes: maxInstances,
        cpuCount: config.cpuCount,
        memoryGi: config.memoryGi,
        region,
      },
    });

    return NextResponse.json({
      ok: true,
      service: SERVICE_NAME,
      region,
      maxInstances,
      releasedAt,
      message: `Cloud Run pool (${SERVICE_NAME}) released to 0 instances. Auto-scaling restored (min 0 / max ${maxInstances}).`,
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to release Cloud Run Whisper pool.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

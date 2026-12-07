import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import {
  WhisperPoolConfig,
  getWhisperPoolConfig,
  saveWhisperPoolConfig,
} from "@/lib/admin-store";
import { logAdminEvent } from "@/lib/admin-logs";
import { fetchLiveWhisperHealth } from "@/lib/whisper-client";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  const shouldPing = request.nextUrl.searchParams.get("ping") === "true";
  const [config, liveHealth] = await Promise.all([
    getWhisperPoolConfig(),
    shouldPing ? fetchLiveWhisperHealth() : Promise.resolve(null),
  ]);
  return NextResponse.json({ config, liveHealth });
}

export async function PUT(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as Partial<WhisperPoolConfig>;

    const patch: Partial<WhisperPoolConfig> = {};
    if (body.mode === "cloud_run" || body.mode === "local") patch.mode = body.mode;
    if (body.accelerator === "cpu" || body.accelerator === "gpu") patch.accelerator = body.accelerator;
    if (typeof body.localUrl === "string" && body.localUrl.trim()) patch.localUrl = body.localUrl.trim();
    if (typeof body.cloudRunUrl === "string" && body.cloudRunUrl.trim()) patch.cloudRunUrl = body.cloudRunUrl.trim();
    if (typeof body.cloudRunRegion === "string" && body.cloudRunRegion.trim()) patch.cloudRunRegion = body.cloudRunRegion.trim();
    if (
      body.modelSize &&
      ["tiny.en", "base.en", "small.en", "medium.en", "large-v3"].includes(body.modelSize)
    ) {
      patch.modelSize = body.modelSize;
    }
    if (typeof body.cpuCount === "number" && body.cpuCount >= 1 && body.cpuCount <= 32) {
      patch.cpuCount = body.cpuCount;
    }
    if (typeof body.memoryGi === "number" && body.memoryGi >= 2 && body.memoryGi <= 128) {
      patch.memoryGi = body.memoryGi;
    }
    if (typeof body.gpuType === "string" && body.gpuType.trim()) {
      patch.gpuType = body.gpuType.trim();
    }
    if (typeof body.gpuCount === "number" && (body.gpuCount === 0.5 || body.gpuCount === 1)) {
      patch.gpuCount = body.gpuCount;
    }
    if (typeof body.minInstances === "number" && body.minInstances >= 0 && body.minInstances <= 10) {
      patch.minInstances = Math.floor(body.minInstances);
    }
    if (typeof body.maxInstances === "number" && body.maxInstances >= 1 && body.maxInstances <= 20) {
      patch.maxInstances = Math.floor(body.maxInstances);
    }
    if (typeof body.concurrency === "number" && body.concurrency >= 1 && body.concurrency <= 10) {
      patch.concurrency = body.concurrency;
    }

    const config = await saveWhisperPoolConfig(patch, admin.email);
    await logAdminEvent({
      category: "pool_scaling",
      eventType: "pool_config_changed",
      severity: "INFO",
      message: `Pool config updated by ${admin.email}: ${config.mode} · ${config.accelerator.toUpperCase()} · ${config.modelSize} · ${config.cpuCount} vCPU / ${config.memoryGi} GiB · min ${config.minInstances ?? 0} / max ${config.maxInstances} nodes`,
      requestedBy: admin.email,
      poolShape: {
        mode: config.mode,
        accelerator: config.accelerator,
        modelSize: config.modelSize,
        activeNodes: config.minInstances ?? 0,
        minNodes: config.minInstances ?? 0,
        maxNodes: config.maxInstances,
        cpuCount: config.cpuCount,
        memoryGi: config.memoryGi,
        region: config.mode === "cloud_run" ? config.cloudRunRegion : "localhost",
      },
    });
    return NextResponse.json({ config });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to save Whisper pool config.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

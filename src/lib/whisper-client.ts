import { execFile } from "child_process";
import { promisify } from "util";
import { GoogleAuth } from "google-auth-library";
import { TranscriptSegment } from "./types";
import { getWhisperPoolConfig } from "./admin-store";

const execFileAsync = promisify(execFile);

export interface WhisperTranscribeResult {
  model: string;
  language: string;
  durationSec: number;
  processingSec: number;
  segments: TranscriptSegment[];
}

/**
 * Resolves the Cloud Run base URL for our self-hosted Whisper service.
 */
export function getWhisperServiceBaseUrl(): string | null {
  const raw =
    process.env.WHISPER_SERVICE_URL?.trim() ||
    process.env.WHISPER_FALLBACK_URL?.trim() ||
    "";
  if (!raw) return null;
  // Strip trailing /v1/transcribe or trailing slash to get the Cloud Run audience URL
  return raw.replace(/\/v1\/transcribe\/?$/, "").replace(/\/+$/, "");
}

/**
 * Obtains a Google-signed OIDC Identity Token for invoking the locked-down
 * Cloud Run Whisper service (--no-allow-unauthenticated).
 *
 * 1. In GCP (Cloud Run, GKE, GCE) or with GOOGLE_APPLICATION_CREDENTIALS, uses
 *    google-auth-library's getIdTokenClient(audience).
 * 2. In local development with gcloud user credentials, falls back to
 *    `gcloud auth print-identity-token`.
 */
async function getCloudRunIdentityToken(audienceUrl: string): Promise<string> {
  // Attempt 1: google-auth-library (Service Account / GCP Metadata Server)
  try {
    const auth = new GoogleAuth();
    const client = await auth.getIdTokenClient(audienceUrl);
    const headers = await client.getRequestHeaders();
    const authHeader =
      typeof headers.get === "function"
        ? headers.get("authorization") || headers.get("Authorization")
        : (headers as unknown as Record<string, string>)["Authorization"] ||
          (headers as unknown as Record<string, string>)["authorization"];
    if (authHeader?.startsWith("Bearer ")) {
      return authHeader.slice(7).trim();
    }
  } catch {
    // Expected when using local gcloud user ADC instead of a service account
  }

  // Attempt 2: Local gcloud CLI identity token (for authorized user or SA impersonation)
  const impersonateSa = process.env.WHISPER_IMPERSONATE_SA?.trim();
  const args = impersonateSa
    ? [
        "auth",
        "print-identity-token",
        `--impersonate-service-account=${impersonateSa}`,
        `--audiences=${audienceUrl}`,
      ]
    : ["auth", "print-identity-token"];

  const { stdout } = await execFileAsync("gcloud", args, {
    timeout: 15_000,
    env: {
      ...process.env,
      ...(process.env.WHISPER_GCP_PROJECT?.trim()
        ? { CLOUDSDK_BILLING_QUOTA_PROJECT: process.env.WHISPER_GCP_PROJECT.trim() }
        : {}),
      CLOUDSDK_METRICS_ENVIRONMENT: `${
        process.env.CLOUDSDK_METRICS_ENVIRONMENT
          ? `${process.env.CLOUDSDK_METRICS_ENVIRONMENT} `
          : ""
      }datacloud.antigravity`,
    },
  });

  const token = stdout.trim();
  if (!token) {
    throw new Error("Could not obtain a Google OIDC identity token for Cloud Run.");
  }
  return token;
}

export interface LiveWhisperHealth {
  reachable: boolean;
  endpoint: string;
  service?: string;
  revision?: string;
  accelerator?: "cpu" | "gpu";
  device?: string;
  gpuType?: string;
  modelSize?: string;
  computeType?: string;
  cpuCount?: number;
  memoryGi?: number;
  region?: string;
  error?: string;
}

/**
 * Determines whether to use the local Whisper URL.
 * On Cloud Run (K_SERVICE is set), localhost/127.0.0.1 is unreachable, so we
 * automatically fall back to Cloud Run Whisper while keeping Mac dev on M5 Max.
 */
function shouldUseLocalWhisper(poolConfig: { mode: string; localUrl?: string }): boolean {
  if (poolConfig.mode !== "local") return false;
  if (process.env.K_SERVICE) {
    const url = (poolConfig.localUrl || "").toLowerCase();
    if (!url || url.includes("127.0.0.1") || url.includes("localhost")) {
      return false;
    }
  }
  return true;
}

/**
 * Queries the live Whisper service's /health endpoint (with OIDC auth for Cloud Run)
 * so the Admin UI always shows the ACTUAL verified hardware running in production.
 */
export async function fetchLiveWhisperHealth(): Promise<LiveWhisperHealth> {
  const poolConfig = await getWhisperPoolConfig();
  const isLocal = shouldUseLocalWhisper(poolConfig);
  const baseUrl = (
    isLocal
      ? poolConfig.localUrl
      : poolConfig.cloudRunUrl || getWhisperServiceBaseUrl() || ""
  )
    .replace(/\/v1\/transcribe\/?$/, "")
    .replace(/\/+$/, "");

  if (!baseUrl) {
    return { reachable: false, endpoint: "", error: "No Whisper URL configured." };
  }

  try {
    const headers: Record<string, string> = {};
    if (!isLocal) {
      const idToken = await getCloudRunIdentityToken(baseUrl);
      headers["Authorization"] = `Bearer ${idToken}`;
    }

    const res = await fetch(`${baseUrl}/health`, {
      headers,
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      return {
        reachable: false,
        endpoint: baseUrl,
        error: `HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as {
      status?: string;
      instanceConfig?: {
        service?: string;
        revision?: string;
        accelerator?: "cpu" | "gpu";
        device?: string;
        gpuType?: string;
        modelSize?: string;
        computeType?: string;
        cpuCount?: number;
        memoryGi?: number;
        region?: string;
      };
    };

    const cfg = data.instanceConfig;
    return {
      reachable: true,
      endpoint: baseUrl,
      service: cfg?.service,
      revision: cfg?.revision,
      accelerator: cfg?.accelerator,
      device: cfg?.device,
      gpuType: cfg?.gpuType,
      modelSize: cfg?.modelSize,
      computeType: cfg?.computeType,
      cpuCount: cfg?.cpuCount,
      memoryGi: cfg?.memoryGi,
      region: cfg?.region,
    };
  } catch (err) {
    return {
      reachable: false,
      endpoint: baseUrl,
      error: err instanceof Error ? err.message : "Health check failed",
    };
  }
}

/**
 * Opens an authenticated NDJSON streaming request to the configured Whisper pool
 * (either Local or Cloud Run based on Firestore `config/whisper_pool`).
 */
export async function openCloudRunWhisperStream(params: {
  audioUrl: string;
  language?: string;
  startOffsetSec?: number;
}): Promise<Response> {
  const poolConfig = await getWhisperPoolConfig();
  const isLocal = shouldUseLocalWhisper(poolConfig);
  const baseUrl = (
    isLocal
      ? poolConfig.localUrl
      : poolConfig.cloudRunUrl || getWhisperServiceBaseUrl() || ""
  )
    .replace(/\/v1\/transcribe\/?$/, "")
    .replace(/\/+$/, "");

  if (!baseUrl) {
    throw new Error("Whisper service URL is not configured.");
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (!isLocal) {
    const idToken = await getCloudRunIdentityToken(baseUrl);
    headers["Authorization"] = `Bearer ${idToken}`;
  }

  const endpoint = `${baseUrl}/v1/transcribe/stream`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      audioUrl: params.audioUrl,
      language: params.language || "en",
      startOffsetSec: params.startOffsetSec || 0,
    }),
    signal: AbortSignal.timeout(900_000),
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error(
      `Cloud Run rejected the request (HTTP ${res.status}): identity is not authorized with roles/run.invoker.`
    );
  }

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Cloud Run Whisper error (HTTP ${res.status}): ${errText.slice(0, 300)}`);
  }

  return res;
}

/**
 * Calls the private Cloud Run Whisper service with an OIDC Bearer token (synchronous).
 */
export async function transcribeWithCloudRunWhisper(params: {
  audioUrl: string;
  language?: string;
}): Promise<WhisperTranscribeResult> {
  const baseUrl = getWhisperServiceBaseUrl();
  if (!baseUrl) {
    throw new Error("WHISPER_SERVICE_URL is not configured.");
  }

  const idToken = await getCloudRunIdentityToken(baseUrl);
  const endpoint = `${baseUrl}/v1/transcribe`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      audioUrl: params.audioUrl,
      language: params.language || "en",
    }),
    // Podcast episodes can take a few minutes on CPU Whisper
    signal: AbortSignal.timeout(600_000),
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error(
      `Cloud Run rejected the request (HTTP ${res.status}): identity is not authorized with roles/run.invoker.`
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Cloud Run Whisper error (HTTP ${res.status}): ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as WhisperTranscribeResult;
  return data;
}

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import {
  VoiceSetupConfig,
  getVoiceSetupConfig,
  saveVoiceSetupConfig,
} from "@/lib/admin-store";

interface ElevenLabsVoiceSummary {
  voiceId: string;
  name: string;
  category?: string;
}

async function fetchElevenLabsVoices(apiKey: string): Promise<ElevenLabsVoiceSummary[]> {
  try {
    const res = await fetch("https://api.elevenlabs.io/v1/voices", {
      headers: { "xi-api-key": apiKey },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      voices?: Array<{ voice_id?: string; name?: string; category?: string }>;
    };
    return (data.voices || [])
      .filter((v) => Boolean(v.voice_id && v.name))
      .map((v) => ({
        voiceId: v.voice_id!,
        name: v.name!,
        category: v.category,
      }));
  } catch {
    return [];
  }
}

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  const config = await getVoiceSetupConfig();
  const elevenLabsKey = process.env.ELEVENLABS_API_KEY?.trim() || "";
  const elevenLabsVoices = elevenLabsKey ? await fetchElevenLabsVoices(elevenLabsKey) : [];

  return NextResponse.json({
    config,
    elevenLabsConfigured: Boolean(elevenLabsKey),
    elevenLabsVoices,
  });
}

export async function PUT(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as Partial<VoiceSetupConfig>;
    const patch: Partial<VoiceSetupConfig> = {};

    if (
      body.provider === "elevenlabs" ||
      body.provider === "google_cloud_tts" ||
      body.provider === "browser"
    ) {
      patch.provider = body.provider;
    }
    if (typeof body.defaultVoiceId === "string" && body.defaultVoiceId.trim()) {
      patch.defaultVoiceId = body.defaultVoiceId.trim();
    }
    if (typeof body.elevenLabsVoiceId === "string" && body.elevenLabsVoiceId.trim()) {
      patch.elevenLabsVoiceId = body.elevenLabsVoiceId.trim();
    }
    if (typeof body.elevenLabsModelId === "string" && body.elevenLabsModelId.trim()) {
      patch.elevenLabsModelId = body.elevenLabsModelId.trim();
    }
    if (
      typeof body.defaultSpeakingRate === "number" &&
      body.defaultSpeakingRate >= 0.6 &&
      body.defaultSpeakingRate <= 1.8
    ) {
      patch.defaultSpeakingRate = body.defaultSpeakingRate;
    }
    if (Array.isArray(body.enabledVoiceIds)) {
      patch.enabledVoiceIds = body.enabledVoiceIds.filter((id) => typeof id === "string");
    }

    const config = await saveVoiceSetupConfig(patch, admin.email);
    return NextResponse.json({ config });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to save voice setup.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

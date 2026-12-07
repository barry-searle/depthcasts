import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import {
  VoiceSetupConfig,
  getVoiceSetupConfig,
  saveVoiceSetupConfig,
} from "@/lib/admin-store";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  const config = await getVoiceSetupConfig();
  return NextResponse.json({ config });
}

export async function PUT(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as Partial<VoiceSetupConfig>;
    const patch: Partial<VoiceSetupConfig> = {};

    if (body.provider === "google_cloud_tts" || body.provider === "browser") {
      patch.provider = body.provider;
    }
    if (typeof body.defaultVoiceId === "string" && body.defaultVoiceId.trim()) {
      patch.defaultVoiceId = body.defaultVoiceId.trim();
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

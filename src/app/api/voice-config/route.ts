import { NextResponse } from "next/server";
import { getVoiceSetupConfig } from "@/lib/admin-store";
import {
  CLOUD_TTS_VOICES,
  CloudVoiceOption,
  ELEVENLABS_DEFAULT_VOICE_ID,
} from "@/lib/voice-settings";

export async function GET() {
  const config = await getVoiceSetupConfig();
  const enabledSet = new Set(config.enabledVoiceIds || []);

  const elevenId =
    config.elevenLabsVoiceId?.trim() ||
    process.env.ELEVENLABS_VOICE_ID?.trim() ||
    ELEVENLABS_DEFAULT_VOICE_ID;
  const fullElevenId = `elevenlabs:${elevenId}`;

  const voices: CloudVoiceOption[] = [];

  // Include configured ElevenLabs voice if provider is elevenlabs OR explicitly enabled
  if (
    config.provider === "elevenlabs" ||
    enabledSet.has(fullElevenId) ||
    enabledSet.has(`elevenlabs:${ELEVENLABS_DEFAULT_VOICE_ID}`)
  ) {
    voices.push({
      id: fullElevenId,
      name: "ElevenLabs Voice",
      accent: "ElevenLabs",
      gender: "Custom",
      style: `Ultra-low-latency ElevenLabs (${config.elevenLabsModelId || "eleven_flash_v2_5"}) · Gemini brain`,
      tier: "ElevenLabs Flash v2.5",
    });
  }

  // Include only Chirp 3: HD voices explicitly enabled in Admin -> Voice Setup
  for (const v of CLOUD_TTS_VOICES) {
    if (v.id.startsWith("elevenlabs:")) continue;
    if (enabledSet.has(v.id)) {
      voices.push(v);
    }
  }

  const defaultVoiceId =
    config.provider === "elevenlabs"
      ? fullElevenId
      : voices.find((v) => v.id === config.defaultVoiceId)?.id ||
        voices[0]?.id ||
        fullElevenId;

  return NextResponse.json({
    provider: config.provider,
    defaultVoiceId,
    defaultSpeakingRate: config.defaultSpeakingRate || 1.05,
    voices,
  });
}

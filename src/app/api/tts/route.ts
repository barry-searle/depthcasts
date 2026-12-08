import { NextRequest, NextResponse } from "next/server";
import textToSpeech from "@google-cloud/text-to-speech";
import { ELEVENLABS_DEFAULT_VOICE_ID } from "@/lib/voice-settings";

const PROJECT_ID =
  process.env.GCP_PROJECT_ID?.trim() ||
  process.env.WHISPER_GCP_PROJECT?.trim() ||
  "intellicast-516918";

let ttsClient: InstanceType<typeof textToSpeech.TextToSpeechClient> | null = null;

function getTtsClient() {
  if (!ttsClient) {
    ttsClient = new textToSpeech.TextToSpeechClient({
      projectId: PROJECT_ID,
      quotaProjectId: PROJECT_ID,
    });
  }
  return ttsClient;
}

async function synthesizeElevenLabs(
  text: string,
  voiceId: string,
  speakingRate: number,
  apiKey: string
): Promise<Response> {
  // ElevenLabs speed range is 0.7 to 1.2
  const speed = Math.min(1.2, Math.max(0.7, speakingRate));
  const modelId = process.env.ELEVENLABS_MODEL_ID?.trim() || "eleven_flash_v2_5";

  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text,
        model_id: modelId,
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
          speed,
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`ElevenLabs TTS failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const audioBuffer = await res.arrayBuffer();
  return new Response(audioBuffer, {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "no-store",
      "X-TTS-Provider": "elevenlabs",
    },
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      text?: string;
      voiceName?: string;
      speakingRate?: number;
    };

    const text = body.text?.trim();
    if (!text) {
      return NextResponse.json({ error: "`text` is required." }, { status: 400 });
    }

    const safeText = text.slice(0, 4500);
    const speakingRate =
      typeof body.speakingRate === "number"
        ? Math.min(1.8, Math.max(0.6, body.speakingRate))
        : 1.0;

    const elevenLabsKey = process.env.ELEVENLABS_API_KEY?.trim();
    const defaultElevenLabsVoice =
      process.env.ELEVENLABS_VOICE_ID?.trim() || ELEVENLABS_DEFAULT_VOICE_ID;

    const requestedVoice = body.voiceName?.trim();
    const wantsElevenLabs = requestedVoice
      ? requestedVoice.startsWith("elevenlabs:")
      : Boolean(elevenLabsKey);

    if (wantsElevenLabs) {
      if (elevenLabsKey) {
        const voiceId = requestedVoice
          ? requestedVoice.replace(/^elevenlabs:/, "").trim() || defaultElevenLabsVoice
          : defaultElevenLabsVoice;
        return await synthesizeElevenLabs(safeText, voiceId, speakingRate, elevenLabsKey);
      }
      // If ElevenLabs was requested explicitly without an API key, fall back gracefully to Chirp 3 HD
    }

    const voiceName =
      requestedVoice && !requestedVoice.startsWith("elevenlabs:")
        ? requestedVoice
        : "en-US-Chirp3-HD-Kore";
    // Derive languageCode from voiceName prefix (e.g. "en-US-Chirp3-HD-Kore" -> "en-US")
    const langMatch = voiceName.match(/^([a-z]{2}-[A-Z]{2})-/);
    const languageCode = langMatch ? langMatch[1] : "en-US";

    const client = getTtsClient();
    const [response] = await client.synthesizeSpeech({
      input: { text: safeText },
      voice: {
        languageCode,
        name: voiceName,
      },
      audioConfig: {
        audioEncoding: "MP3",
        speakingRate,
      },
    });

    if (!response.audioContent) {
      return NextResponse.json({ error: "No audio returned by Cloud TTS." }, { status: 502 });
    }

    const audioBytes =
      response.audioContent instanceof Uint8Array
        ? response.audioContent
        : Buffer.from(response.audioContent as string, "base64");

    return new Response(Buffer.from(audioBytes), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
        "X-TTS-Provider": "google_cloud_tts",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "TTS synthesis failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import textToSpeech from "@google-cloud/text-to-speech";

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

    const voiceName = body.voiceName?.trim() || "en-US-Chirp3-HD-Kore";
    // Derive languageCode from voiceName prefix (e.g. "en-US-Chirp3-HD-Kore" -> "en-US")
    const langMatch = voiceName.match(/^([a-z]{2}-[A-Z]{2})-/);
    const languageCode = langMatch ? langMatch[1] : "en-US";
    const speakingRate =
      typeof body.speakingRate === "number"
        ? Math.min(1.8, Math.max(0.6, body.speakingRate))
        : 1.0;

    // Limit single synthesis request to 4,500 chars to stay well within Cloud TTS limits
    const safeText = text.slice(0, 4500);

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
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Cloud TTS synthesis failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

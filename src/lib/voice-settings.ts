export interface CloudVoiceOption {
  id: string;
  name: string;
  accent: string;
  gender: "Female" | "Male" | "Custom";
  style: string;
  tier: "Chirp 3 HD" | "ElevenLabs Flash v2.5";
}

export const ELEVENLABS_DEFAULT_VOICE_ID = "mpPrE1ME25aX3XKAfjCD";

export const CLOUD_TTS_VOICES: CloudVoiceOption[] = [
  {
    id: `elevenlabs:${ELEVENLABS_DEFAULT_VOICE_ID}`,
    name: "ElevenLabs Voice",
    accent: "ElevenLabs",
    gender: "Custom",
    style: "Ultra-low-latency ElevenLabs neural voice paired with Gemini",
    tier: "ElevenLabs Flash v2.5",
  },
  {
    id: "en-US-Chirp3-HD-Kore",
    name: "Kore",
    accent: "US English",
    gender: "Female",
    style: "Crisp, articulate podcast co-host",
    tier: "Chirp 3 HD",
  },
  {
    id: "en-US-Chirp3-HD-Aoede",
    name: "Aoede",
    accent: "US English",
    gender: "Female",
    style: "Warm, expressive & conversational",
    tier: "Chirp 3 HD",
  },
  {
    id: "en-US-Chirp3-HD-Leda",
    name: "Leda",
    accent: "US English",
    gender: "Female",
    style: "Calm, thoughtful & analytical",
    tier: "Chirp 3 HD",
  },
  {
    id: "en-US-Chirp3-HD-Zephyr",
    name: "Zephyr",
    accent: "US English",
    gender: "Female",
    style: "Bright, energetic & lively",
    tier: "Chirp 3 HD",
  },
  {
    id: "en-US-Chirp3-HD-Puck",
    name: "Puck",
    accent: "US English",
    gender: "Male",
    style: "Lively, witty sparring partner",
    tier: "Chirp 3 HD",
  },
  {
    id: "en-US-Chirp3-HD-Charon",
    name: "Charon",
    accent: "US English",
    gender: "Male",
    style: "Deep, measured & authoritative",
    tier: "Chirp 3 HD",
  },
  {
    id: "en-US-Chirp3-HD-Fenrir",
    name: "Fenrir",
    accent: "US English",
    gender: "Male",
    style: "Direct, sharp & confident",
    tier: "Chirp 3 HD",
  },
  {
    id: "en-US-Chirp3-HD-Orus",
    name: "Orus",
    accent: "US English",
    gender: "Male",
    style: "Balanced, natural studio host",
    tier: "Chirp 3 HD",
  },
  {
    id: "en-GB-Chirp3-HD-Aoede",
    name: "Aoede (UK)",
    accent: "British English",
    gender: "Female",
    style: "Warm, articulate British voice",
    tier: "Chirp 3 HD",
  },
  {
    id: "en-GB-Chirp3-HD-Puck",
    name: "Puck (UK)",
    accent: "British English",
    gender: "Male",
    style: "Engaging, conversational British voice",
    tier: "Chirp 3 HD",
  },
  {
    id: "en-GB-Chirp3-HD-Charon",
    name: "Charon (UK)",
    accent: "British English",
    gender: "Male",
    style: "Deep, thoughtful British voice",
    tier: "Chirp 3 HD",
  },
];

export interface VoiceSettings {
  cloudVoiceId: string;
  rate: number;
  autoSpeak: boolean;
  conversationalMode: boolean;
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  cloudVoiceId: `elevenlabs:${ELEVENLABS_DEFAULT_VOICE_ID}`,
  rate: 1.05,
  autoSpeak: true,
  conversationalMode: true,
};

const STORAGE_KEY = "intellicast:voice-settings-v2";

export function loadVoiceSettings(): VoiceSettings {
  if (typeof window === "undefined") return DEFAULT_VOICE_SETTINGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_VOICE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<VoiceSettings>;
    return {
      cloudVoiceId:
        typeof parsed.cloudVoiceId === "string" && parsed.cloudVoiceId
          ? parsed.cloudVoiceId
          : DEFAULT_VOICE_SETTINGS.cloudVoiceId,
      rate: typeof parsed.rate === "number" ? parsed.rate : DEFAULT_VOICE_SETTINGS.rate,
      autoSpeak:
        typeof parsed.autoSpeak === "boolean"
          ? parsed.autoSpeak
          : DEFAULT_VOICE_SETTINGS.autoSpeak,
      conversationalMode:
        typeof parsed.conversationalMode === "boolean"
          ? parsed.conversationalMode
          : DEFAULT_VOICE_SETTINGS.conversationalMode,
    };
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

export function saveVoiceSettings(settings: VoiceSettings): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export function stripMarkdownForSpeech(raw: string): string {
  return raw
    .replace(/^>\s.*$/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    // Strip bracketed or parenthesized positional metadata e.g. [0:49], [1:02:15], [14:32-15:10], (at 14:32)
    .replace(/\[[^\]]*\d{1,2}:\d{2}(?::\d{2})?[^\]]*\]/g, "")
    .replace(/\([^)]*\d{1,2}:\d{2}(?::\d{2})?[^)]*\)/g, "")
    // Strip inline timestamp phrases e.g. "at 14:32", "around 1:02:15", "from 12:10 to 13:45"
    .replace(
      /\b(?:at|around|near|by|from|since|until|before|after)\s+(?:roughly\s+|about\s+|approximately\s+)?~?@?\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:to|–|—|-|and)\s*~?@?\d{1,2}:\d{2}(?::\d{2})?)?\b/gi,
      ""
    )
    // Strip any remaining standalone timestamps e.g. "@42:18", "14:32", "1:04:12", "14:32-15:00"
    .replace(/(?:~|@)?\b\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:–|—|-)\s*\d{1,2}:\d{2}(?::\d{2})?)?\b/g, "")
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    // Clean up orphaned punctuation and extra whitespace left after timestamp removal
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/,\s*,+/g, ",")
    .replace(/\(\s*\)/g, "")
    .replace(/\[\s*\]/g, "")
    .replace(/\s+/g, " ")
    .replace(/([.!?]\s*),\s*/g, "$1")
    .replace(/([:;])\s*,\s*/g, "$1 ")
    .replace(/^[,;:\s]+/, "")
    .trim();
}

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/admin-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin-store")>();
  return {
    ...actual,
    getVoiceSetupConfig: vi.fn(async () => ({
      provider: "elevenlabs" as const,
      defaultVoiceId: "en-US-Chirp3-HD-Kore",
      defaultSpeakingRate: 1.05,
      enabledVoiceIds: ["elevenlabs:mpPrE1ME25aX3XKAfjCD"],
      elevenLabsVoiceId: "mpPrE1ME25aX3XKAfjCD",
      elevenLabsModelId: "eleven_flash_v2_5",
      updatedAt: "2026-12-10T00:00:00.000Z",
    })),
    getUserByEmail: vi.fn(async (email: string) => {
      if (email === "barry.searle@gmail.com") {
        return {
          email,
          name: "Barry",
          level: "admin" as const,
          createdAt: "2026-12-01T00:00:00.000Z",
          updatedAt: "2026-12-01T00:00:00.000Z",
        };
      }
      return null;
    }),
    deleteUser: vi.fn(async (email: string) => ({
      email,
      deletedProfile: true,
      deletedPlaybackDocs: 1,
      deletedFollowedPodcasts: 2,
      deletedPodcastRecords: 1,
      deletedBookmarks: 3,
    })),
  };
});

vi.mock("@/lib/playback-store", () => {
  let memoryState = {
    lastEpisodeId: "ep-1",
    nextUpOrder: ["ep-1", "ep-2"],
    nextUpItems: [],
    playedEpisodeIds: [] as string[],
    progressByEpisode: {
      "ep-1": { episodeId: "ep-1", positionMs: 42_000, updatedAt: "2026-12-10T00:00:00.000Z" },
    },
    updatedAt: "2026-12-10T00:00:00.000Z",
  };
  return {
    getUserPlaybackState: vi.fn(async () => memoryState),
    updateUserPlaybackState: vi.fn(async (_email: string, patch: Record<string, unknown>) => {
      const played = new Set(memoryState.playedEpisodeIds);
      if (patch.episodeId && patch.completed === true) played.add(String(patch.episodeId));
      if (patch.episodeId && patch.completed === false) played.delete(String(patch.episodeId));
      memoryState = {
        ...memoryState,
        ...(patch.lastEpisodeId ? { lastEpisodeId: String(patch.lastEpisodeId) } : {}),
        ...(Array.isArray(patch.nextUpOrder) ? { nextUpOrder: patch.nextUpOrder as string[] } : {}),
        playedEpisodeIds: Array.from(played),
        ...(patch.episodeId && typeof patch.positionMs === "number"
          ? {
              progressByEpisode: {
                ...memoryState.progressByEpisode,
                [String(patch.episodeId)]: {
                  episodeId: String(patch.episodeId),
                  positionMs: patch.positionMs,
                  ...(typeof patch.completed === "boolean" ? { completed: patch.completed } : {}),
                  updatedAt: new Date().toISOString(),
                },
              },
            }
          : {}),
      };
      return memoryState;
    }),
  };
});

import { GET as getVoiceConfig } from "@/app/api/voice-config/route";
import { POST as postTts } from "@/app/api/tts/route";
import { GET as getPlayback, PUT as putPlayback } from "@/app/api/playback/route";
import { DELETE as deleteAdminUser } from "@/app/api/admin/users/route";
import { createSignedSessionToken } from "@/lib/admin-auth";

describe("API integration routes", () => {
  const originalFetch = global.fetch;
  const originalElevenKey = process.env.ELEVENLABS_API_KEY;

  beforeEach(() => {
    process.env.ELEVENLABS_API_KEY = "sk_test_mock_key";
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalElevenKey === undefined) delete process.env.ELEVENLABS_API_KEY;
    else process.env.ELEVENLABS_API_KEY = originalElevenKey;
  });

  it("GET /api/voice-config returns only Admin-enabled voices", async () => {
    const res = await getVoiceConfig();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.provider).toBe("elevenlabs");
    expect(data.voices).toHaveLength(1);
    expect(data.voices[0].id).toBe("elevenlabs:mpPrE1ME25aX3XKAfjCD");
  });

  it("POST /api/tts strips positional timestamps before calling ElevenLabs", async () => {
    let sentBody = "";
    let sentUrl = "";
    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      sentUrl = String(input);
      sentBody = String(init?.body || "");
      return new Response(new Uint8Array([0xff, 0xfb, 0x90, 0x00]), {
        status: 200,
        headers: { "Content-Type": "audio/mpeg" },
      });
    }) as typeof fetch;

    const req = new NextRequest("https://depthcasts.com/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: "Summary [14:32]: At 04:15 the host said **scaling** continues (1:02:10–1:04:00).",
      }),
    });

    const res = await postTts(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("X-TTS-Provider")).toBe("elevenlabs");
    expect(sentUrl).toContain("mpPrE1ME25aX3XKAfjCD");
    const parsedBody = JSON.parse(sentBody) as { text: string; model_id: string };
    expect(parsedBody.model_id).toBe("eleven_flash_v2_5");
    expect(parsedBody.text).not.toMatch(/\d{1,2}:\d{2}/);
    expect(parsedBody.text).not.toContain("**");
    expect(parsedBody.text).toContain("scaling continues");
  });

  it("POST /api/tts rejects empty text with 400", async () => {
    const req = new NextRequest("https://depthcasts.com/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "   " }),
    });
    const res = await postTts(req);
    expect(res.status).toBe(400);
  });

  it("GET and PUT /api/playback syncs position and Next Up order for authenticated user", async () => {
    const token = createSignedSessionToken("barry.searle@gmail.com", "Barry", "admin");

    const putReq = new NextRequest("https://depthcasts.com/api/playback", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        episodeId: "ep-2",
        positionMs: 95_000,
        lastEpisodeId: "ep-2",
        nextUpOrder: ["ep-2", "ep-1"],
      }),
    });
    const putRes = await putPlayback(putReq);
    expect(putRes.status).toBe(200);

    const getReq = new NextRequest("https://depthcasts.com/api/playback", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const getRes = await getPlayback(getReq);
    expect(getRes.status).toBe(200);
    const data = await getRes.json();
    expect(data.state.lastEpisodeId).toBe("ep-2");
    expect(data.state.nextUpOrder).toEqual(["ep-2", "ep-1"]);
    expect(data.state.progressByEpisode["ep-2"].positionMs).toBe(95_000);
  });

  it("PUT /api/playback persists completed=true and playedEpisodeIds when marked as played", async () => {
    const token = createSignedSessionToken("barry.searle@gmail.com", "Barry", "admin");
    const putReq = new NextRequest("https://depthcasts.com/api/playback", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        episodeId: "ep-2",
        positionMs: 180_000,
        completed: true,
        nextUpOrder: ["ep-1"],
      }),
    });
    const putRes = await putPlayback(putReq);
    expect(putRes.status).toBe(200);
    const data = await putRes.json();
    expect(data.state.playedEpisodeIds).toContain("ep-2");
    expect(data.state.nextUpOrder).toEqual(["ep-1"]);
  });

  it("DELETE /api/admin/users cascades full user purge for admin and blocks self-delete", async () => {
    const adminToken = createSignedSessionToken("barry.searle@gmail.com", "Barry", "admin");

    // Self-delete is rejected
    const selfReq = new NextRequest(
      "https://depthcasts.com/api/admin/users?email=barry.searle@gmail.com",
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminToken}` },
      }
    );
    const selfRes = await deleteAdminUser(selfReq);
    expect(selfRes.status).toBe(400);

    // Deleting a test user returns full purge report
    const delReq = new NextRequest(
      "https://depthcasts.com/api/admin/users?email=testuser@example.com",
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminToken}` },
      }
    );
    const delRes = await deleteAdminUser(delReq);
    expect(delRes.status).toBe(200);
    const delData = await delRes.json();
    expect(delData.deleted).toBe("testuser@example.com");
    expect(delData.report).toMatchObject({
      deletedProfile: true,
      deletedPlaybackDocs: 1,
      deletedFollowedPodcasts: 2,
      deletedBookmarks: 3,
    });
  });
});

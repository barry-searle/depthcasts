import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  createSignedSessionToken,
  extractSessionToken,
  parseSignedSessionToken,
} from "@/lib/admin-auth";
import { computeTitleHash } from "@/lib/cloud-transcript-store";
import { computeEpisodeId } from "@/lib/store";
import { detectAndParseTranscript } from "@/lib/transcript-parser";

describe("admin-auth session tokens", () => {
  it("signs and verifies valid admin and user tokens", () => {
    const adminToken = createSignedSessionToken("Barry.Searle@gmail.com ", "Barry", "admin");
    const parsedAdmin = parseSignedSessionToken(adminToken);
    expect(parsedAdmin).not.toBeNull();
    expect(parsedAdmin?.email).toBe("barry.searle@gmail.com");
    expect(parsedAdmin?.level).toBe("admin");

    const userToken = createSignedSessionToken("gabriela.searle@gmail.com", "Gabriela", "user");
    const parsedUser = parseSignedSessionToken(userToken);
    expect(parsedUser?.email).toBe("gabriela.searle@gmail.com");
    expect(parsedUser?.level).toBe("user");
  });

  it("rejects tampered or malformed tokens", () => {
    const token = createSignedSessionToken("barry.searle@gmail.com", "Barry", "admin");
    const [payload, sig] = token.split(".");
    const tampered = `${payload}.${sig.slice(0, -2)}AA`;
    expect(parseSignedSessionToken(tampered)).toBeNull();
    expect(parseSignedSessionToken("not-a-valid-token")).toBeNull();
    expect(parseSignedSessionToken(undefined)).toBeNull();
  });

  it("prefers Authorization Bearer token over cookie", () => {
    const req = new NextRequest("https://depthcasts.com/api/episodes", {
      headers: {
        Authorization: "Bearer mobile-token-123",
        Cookie: `${ADMIN_SESSION_COOKIE}=web-cookie-456`,
      },
    });
    expect(extractSessionToken(req)).toBe("mobile-token-123");

    const cookieOnly = new NextRequest("https://depthcasts.com/api/episodes", {
      headers: {
        Cookie: `${ADMIN_SESSION_COOKIE}=web-cookie-456`,
      },
    });
    expect(extractSessionToken(cookieOnly)).toBe("web-cookie-456");
  });
});

describe("episode hashing and deduplication", () => {
  it("computes deterministic title hashes ignoring case and whitespace", () => {
    const a = computeTitleHash("Big Technology Podcast", "Is OpenAI Stuck?");
    const b = computeTitleHash("  big   technology podcast ", "is openai   stuck? ");
    expect(a).toBe(b);
    expect(a).toHaveLength(64);
  });

  it("computes stable 24-char episode IDs from guid or audioUrl", () => {
    const id1 = computeEpisodeId("GUID-123", "https://example.com/a.mp3");
    const id2 = computeEpisodeId(" guid-123 ", "https://example.com/b.mp3");
    expect(id1).toBe(id2);
    expect(id1).toHaveLength(24);
  });
});

describe("transcript parser", () => {
  it("parses WebVTT transcripts into timestamped segments", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:04.500
Host: Welcome to Depthcasts.

00:00:05.000 --> 00:00:09.250
Guest: Great to be here.`;

    const parsed = detectAndParseTranscript(vtt, "transcript.vtt");
    expect(parsed.source).toBe("vtt");
    expect(parsed.segments).toHaveLength(2);
    expect(parsed.segments[0].startMs).toBe(1000);
    expect(parsed.segments[0].endMs).toBe(4500);
    expect(parsed.segments[1].text).toContain("Great to be here.");
  });
});

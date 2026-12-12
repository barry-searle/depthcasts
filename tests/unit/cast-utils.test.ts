import { describe, expect, it } from "vitest";
import { inferAudioMimeType } from "@/lib/use-cast";

describe("Web Cast audio MIME detection (Changelist 1.9)", () => {
  it("detects common podcast audio container formats", () => {
    expect(inferAudioMimeType("https://cdn.example.com/episode.mp3?src=rss")).toBe("audio/mpeg");
    expect(inferAudioMimeType("https://cdn.example.com/episode.m4a")).toBe("audio/mp4");
    expect(inferAudioMimeType("https://cdn.example.com/episode.ogg")).toBe("audio/ogg");
    expect(inferAudioMimeType("https://cdn.example.com/episode.wav")).toBe("audio/wav");
    expect(inferAudioMimeType("https://cdn.example.com/episode.aac")).toBe("audio/aac");
  });

  it("defaults to audio/mpeg for dynamic redirect URLs without extension", () => {
    expect(inferAudioMimeType("https://traffic.megaphone.fm/ABC123456789")).toBe("audio/mpeg");
  });
});

import { describe, expect, it } from "vitest";
import {
  TRANSCRIPT_AUTOSCROLL_STORAGE_KEY,
  loadTranscriptAutoScroll,
  saveTranscriptAutoScroll,
} from "@/lib/transcript-prefs";

function createMemoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe("Transcript auto-scroll preference (Changelist 2.0)", () => {
  it("defaults to false when no preference has been saved", () => {
    const storage = createMemoryStorage();
    expect(loadTranscriptAutoScroll(storage)).toBe(false);
  });

  it("persists true when the user explicitly turns auto-scroll on", () => {
    const storage = createMemoryStorage();
    saveTranscriptAutoScroll(true, storage);
    expect(storage.getItem(TRANSCRIPT_AUTOSCROLL_STORAGE_KEY)).toBe("true");
    expect(loadTranscriptAutoScroll(storage)).toBe(true);
  });

  it("persists false when the user turns auto-scroll back off", () => {
    const storage = createMemoryStorage();
    saveTranscriptAutoScroll(true, storage);
    saveTranscriptAutoScroll(false, storage);
    expect(storage.getItem(TRANSCRIPT_AUTOSCROLL_STORAGE_KEY)).toBe("false");
    expect(loadTranscriptAutoScroll(storage)).toBe(false);
  });

  it("returns false safely if storage throws or is unavailable", () => {
    const brokenStorage = {
      getItem: () => {
        throw new Error("storage blocked");
      },
    };
    expect(loadTranscriptAutoScroll(brokenStorage)).toBe(false);
    expect(loadTranscriptAutoScroll(null)).toBe(false);
  });
});

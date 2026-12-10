import { describe, expect, it } from "vitest";
import { stripMarkdownForSpeech } from "@/lib/voice-settings";

describe("stripMarkdownForSpeech", () => {
  it("removes bracketed and parenthesized timestamps and ranges", () => {
    const input =
      "Here is a summary: **OpenAI scaling** [14:32] — Earlier at 04:15 he argued compute plateaus, whereas (around 1:02:15) he shifts to test-time compute [1:02:10–1:04:00].";
    const out = stripMarkdownForSpeech(input);
    expect(out).not.toMatch(/\d{1,2}:\d{2}/);
    expect(out).not.toContain("[");
    expect(out).not.toContain("]");
    expect(out).not.toContain("**");
    expect(out).toContain("OpenAI scaling");
    expect(out).toContain("test-time compute.");
  });

  it("removes inline timestamp phrases and cleans orphaned punctuation", () => {
    const input =
      "1. **Main Point** (@42:18): From 12:10 to 13:45, the guest explains why latency matters.";
    const out = stripMarkdownForSpeech(input);
    expect(out).toBe("Main Point: the guest explains why latency matters.");
  });

  it("removes leading 'At 0:49,' cleanly without leading punctuation", () => {
    const input = "At 0:49, Alex asks whether enterprise AI is stuck.";
    const out = stripMarkdownForSpeech(input);
    expect(out).toBe("Alex asks whether enterprise AI is stuck.");
  });

  it("strips blockquotes, markdown headers, and inline code", () => {
    const input = "> Quoted line\n## Key Takeaway\nUse `float16` for *fast* inference.";
    const out = stripMarkdownForSpeech(input);
    expect(out).toBe("Key Takeaway Use float16 for fast inference.");
  });
});

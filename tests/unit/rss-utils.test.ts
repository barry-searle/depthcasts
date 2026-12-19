import { describe, expect, it } from "vitest";
import { cleanShowNotes, sortEpisodesReverseChronological } from "@/lib/rss-utils";

describe("RSS show notes & reverse chronological ordering (Changelist 2.2)", () => {
  it("preserves full multi-paragraph show notes and links instead of truncating at 320 chars", () => {
    const longHtml = `<p>In this episode we unpack AI agents.</p><p>Links mentioned:</p><ul><li>https://example.com/paper</li><li>https://example.com/book</li></ul><p>${"Detail ".repeat(80)}</p>`;
    const cleaned = cleanShowNotes(longHtml);
    expect(cleaned).toBeDefined();
    expect(cleaned!.length).toBeGreaterThan(400);
    expect(cleaned).toContain("In this episode we unpack AI agents.");
    expect(cleaned).toContain("• https://example.com/paper");
    expect(cleaned).not.toContain("<p>");
  });

  it("sorts podcast episodes strictly in reverse chronological order (newest first)", () => {
    const unsorted = [
      { title: "Oldest", pubDate: "Mon, 01 Jan 2024 10:00:00 GMT" },
      { title: "Undated", pubDate: undefined },
      { title: "Newest", pubDate: "Fri, 18 Dec 2026 12:00:00 GMT" },
      { title: "Middle", pubDate: "Wed, 15 Oct 2025 09:00:00 GMT" },
    ];

    const sorted = sortEpisodesReverseChronological(unsorted);
    expect(sorted.map((e) => e.title)).toEqual(["Newest", "Middle", "Oldest", "Undated"]);
  });
});

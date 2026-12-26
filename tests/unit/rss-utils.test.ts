import { describe, expect, it } from "vitest";
import {
  cleanShowNotes,
  formatEpisodePubDate,
  pickFullestShowNotes,
  pickLongerDescription,
  sortEpisodesReverseChronological,
  sortQueueByPubDate,
} from "@/lib/rss-utils";

describe("RSS show notes & reverse chronological ordering (Changelist 2.2)", () => {
  it("never truncates show notes even when very long (15,000+ chars) and preserves links & entities", () => {
    const repeatedBody = "Detailed episode chapter notes and references. ".repeat(350);
    const longHtml = `<p>In this episode we unpack AI agents&#8217; future.</p><p>Read the <a href="https://example.com/paper">full research paper</a>.</p><ul><li>https://example.com/book</li></ul><p>${repeatedBody}END_MARKER</p>`;
    const cleaned = cleanShowNotes(longHtml);
    expect(cleaned).toBeDefined();
    expect(cleaned!.length).toBeGreaterThan(15_000);
    expect(cleaned).toContain("AI agents’ future.");
    expect(cleaned).toContain("full research paper (https://example.com/paper)");
    expect(cleaned).toContain("• https://example.com/book");
    expect(cleaned!.endsWith("END_MARKER")).toBe(true);
    expect(cleaned).not.toContain("<p>");
  });

  it("picks the fullest show notes across content:encoded, description, and itunes:summary", () => {
    const shortTeaser = "<p>Short teaser.</p>";
    const fullEncoded =
      "<p>Short teaser.</p><p>Full guest bio, timestamps 00:00 Intro, 12:30 Deep Dive, and links.</p>";
    expect(pickFullestShowNotes(shortTeaser, fullEncoded, "Summary")).toContain(
      "Full guest bio, timestamps 00:00 Intro"
    );
  });

  it("pickLongerDescription upgrades truncated descriptions without ever downgrading full ones", () => {
    const truncated = "Short old description...";
    const full = "Complete untruncated show notes with all links and timestamps.";
    expect(pickLongerDescription(truncated, full)).toBe(full);
    expect(pickLongerDescription(full, truncated)).toBe(full);
    expect(pickLongerDescription(undefined, null)).toBeUndefined();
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

  it("formats published dates cleanly and sorts queue both newest-first and oldest-first", () => {
    expect(formatEpisodePubDate("Fri, 18 Dec 2026 12:00:00 GMT")).toBe("Dec 18, 2026");
    expect(formatEpisodePubDate(undefined)).toBeNull();

    const queue = [
      { id: "mid", pubDate: "Wed, 15 Oct 2025 09:00:00 GMT" },
      { id: "undated", pubDate: undefined },
      { id: "new", pubDate: "Fri, 18 Dec 2026 12:00:00 GMT" },
      { id: "old", pubDate: "Mon, 01 Jan 2024 10:00:00 GMT" },
    ];

    expect(sortQueueByPubDate(queue, (q) => q.pubDate, "newest").map((q) => q.id)).toEqual([
      "new",
      "mid",
      "old",
      "undated",
    ]);
    expect(sortQueueByPubDate(queue, (q) => q.pubDate, "oldest").map((q) => q.id)).toEqual([
      "old",
      "mid",
      "new",
      "undated",
    ]);
  });
});

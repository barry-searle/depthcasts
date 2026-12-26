import { RssFeedEpisode } from "./types";

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&hellip;/gi, "…")
    .replace(/&rsquo;|&lsquo;/gi, "'")
    .replace(/&rdquo;|&ldquo;/gi, '"')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    });
}

/**
 * Cleans HTML show notes into readable plain text with preserved paragraph breaks
 * and anchor URLs. Never truncates show notes.
 */
export function cleanShowNotes(raw?: unknown): string | undefined {
  if (raw === null || raw === undefined) return undefined;
  const str = typeof raw === "string" ? raw : String(raw);
  if (!str.trim()) return undefined;

  // Preserve href links if the anchor label isn't already the URL itself
  const withLinks = str.replace(
    /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
    (_match, href: string, innerHtml: string) => {
      const cleanHref = decodeHtmlEntities(href).trim();
      const label = innerHtml.replace(/<\/?[^>]+(>|$)/g, "").trim();
      if (!cleanHref || !/^https?:\/\//i.test(cleanHref)) {
        return label;
      }
      if (!label || label.toLowerCase() === cleanHref.toLowerCase() || label.includes(cleanHref)) {
        return cleanHref;
      }
      return `${label} (${cleanHref})`;
    }
  );

  const stripped = withLinks
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<\/?[^>]+(>|$)/g, "");

  const cleaned = decodeHtmlEntities(stripped)
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  return cleaned || undefined;
}

/**
 * Given multiple RSS description tags (e.g., content:encoded, description, itunes:summary),
 * cleans each without truncation and returns the most complete (longest) show notes.
 */
export function pickFullestShowNotes(...candidates: unknown[]): string | undefined {
  let best: string | undefined;
  for (const candidate of candidates) {
    const cleaned = cleanShowNotes(candidate);
    if (cleaned && (!best || cleaned.length > best.length)) {
      best = cleaned;
    }
  }
  return best;
}

/**
 * Picks the longer/more complete description between an existing cached value and a new one,
 * ensuring full show notes are never downgraded to a truncated preview.
 */
export function pickLongerDescription(
  ...candidates: Array<string | undefined | null>
): string | undefined {
  let best: string | undefined;
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (trimmed && (!best || trimmed.length > best.length)) {
      best = trimmed;
    }
  }
  return best;
}

/**
 * Formats an RSS `pubDate` or ISO date string into a concise human-readable date
 * (e.g. "Dec 24, 2026"). Returns null if empty/blank.
 */
export function formatEpisodePubDate(raw?: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const ts = Date.parse(trimmed);
  if (!Number.isFinite(ts)) return trimmed;
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Sorts an arbitrary queue list by each item's published date (`newest` or `oldest`).
 * Items without a parseable `pubDate` preserve their relative order after dated items.
 */
export function sortQueueByPubDate<T>(
  items: T[],
  getPubDate: (item: T) => string | undefined,
  direction: "newest" | "oldest"
): T[] {
  return items
    .map((item, idx) => {
      const raw = getPubDate(item);
      const ts = raw ? Date.parse(raw) : Number.NaN;
      return { item, idx, ts: Number.isFinite(ts) ? ts : null };
    })
    .sort((a, b) => {
      if (a.ts !== null && b.ts !== null) {
        if (a.ts !== b.ts) {
          return direction === "newest" ? b.ts - a.ts : a.ts - b.ts;
        }
        return a.idx - b.idx;
      }
      if (a.ts !== null) return -1;
      if (b.ts !== null) return 1;
      return a.idx - b.idx;
    })
    .map((entry) => entry.item);
}

/**
 * Sorts RSS episodes in strict reverse chronological order (newest `pubDate` first).
 * Episodes without a parseable `pubDate` preserve their relative order after dated episodes.
 */
export function sortEpisodesReverseChronological<T extends Pick<RssFeedEpisode, "pubDate">>(
  episodes: T[]
): T[] {
  return sortQueueByPubDate(episodes, (ep) => ep.pubDate, "newest");
}

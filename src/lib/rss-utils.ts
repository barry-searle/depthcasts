import { RssFeedEpisode } from "./types";

/**
 * Cleans HTML show notes into readable plain text with preserved paragraph breaks,
 * keeping full show notes (up to `maxLength` chars, default 6000) rather than truncating to a blurb.
 */
export function cleanShowNotes(raw?: unknown, maxLength = 6000): string | undefined {
  if (raw === null || raw === undefined) return undefined;
  const str = typeof raw === "string" ? raw : String(raw);
  if (!str.trim()) return undefined;

  const cleaned = str
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<\/?[^>]+(>|$)/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&rsquo;|&lsquo;/gi, "'")
    .replace(/&rdquo;|&ldquo;/gi, '"')
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  if (!cleaned) return undefined;
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1)}…` : cleaned;
}

/**
 * Sorts RSS episodes in strict reverse chronological order (newest `pubDate` first).
 * Episodes without a parseable `pubDate` preserve their relative order after dated episodes.
 */
export function sortEpisodesReverseChronological<T extends Pick<RssFeedEpisode, "pubDate">>(
  episodes: T[]
): T[] {
  return episodes
    .map((ep, idx) => {
      const ts = ep.pubDate ? Date.parse(ep.pubDate) : Number.NaN;
      return { ep, idx, ts: Number.isFinite(ts) ? ts : null };
    })
    .sort((a, b) => {
      if (a.ts !== null && b.ts !== null) {
        if (b.ts !== a.ts) return b.ts - a.ts;
        return a.idx - b.idx;
      }
      if (a.ts !== null) return -1;
      if (b.ts !== null) return 1;
      return a.idx - b.idx;
    })
    .map((item) => item.ep);
}

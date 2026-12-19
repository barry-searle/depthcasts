import { NextRequest, NextResponse } from "next/server";
import { SAMPLE_EPISODES } from "@/lib/sample-episodes";
import { pickFullestShowNotes } from "@/lib/rss-utils";
import { EpisodeRecord, TranscriptSegment } from "@/lib/types";
import { getEpisodesForUser, resolveRequestUserEmail } from "@/lib/user-library";

export interface LocalTranscriptMatch {
  episode: EpisodeRecord;
  matchingSegments: TranscriptSegment[];
  matchedMetadata: boolean;
}

export interface PodcastSearchResult {
  collectionId: number;
  title: string;
  author: string;
  artworkUrl?: string;
  feedUrl?: string;
  genre?: string;
  trackCount?: number;
}

export interface EpisodeSearchResult {
  trackId: number;
  guid: string;
  title: string;
  podcastTitle: string;
  description?: string;
  pubDate?: string;
  durationSec?: number;
  artworkUrl?: string;
  audioUrl?: string;
  feedUrl?: string;
}

interface ItunesPodcastRaw {
  collectionId?: number;
  collectionName?: string;
  artistName?: string;
  artworkUrl600?: string;
  artworkUrl100?: string;
  feedUrl?: string;
  primaryGenreName?: string;
  trackCount?: number;
}

interface ItunesEpisodeRaw {
  trackId?: number;
  episodeGuid?: string;
  trackName?: string;
  collectionName?: string;
  description?: string;
  shortDescription?: string;
  releaseDate?: string;
  trackTimeMillis?: number;
  artworkUrl600?: string;
  artworkUrl160?: string;
  episodeUrl?: string;
  feedUrl?: string;
}

async function fetchItunes<T>(entity: "podcast" | "podcastEpisode", term: string, limit = 8): Promise<T[]> {
  const url = `https://itunes.apple.com/search?media=podcast&entity=${entity}&limit=${limit}&term=${encodeURIComponent(term)}`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Depthcasts/0.1 (+https://depthcasts.com)" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: T[] };
    return Array.isArray(data.results) ? data.results : [];
  } catch {
    return [];
  }
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim() || "";
  if (!query) {
    return NextResponse.json({
      query: "",
      localMatches: [],
      podcasts: [],
      episodes: [],
    });
  }

  const lower = query.toLowerCase();
  const terms = lower.split(/\s+/).filter(Boolean);

  const matchesAllTerms = (haystack: string): boolean => {
    const h = haystack.toLowerCase();
    return terms.every((t) => h.includes(t));
  };

  // 1. Search the signed-in user's own library & synced transcripts
  const email = await resolveRequestUserEmail(request);
  const allLocal = email ? await getEpisodesForUser(email) : [SAMPLE_EPISODES[0]];
  const localMatches: LocalTranscriptMatch[] = [];

  for (const ep of allLocal) {
    const metaText = `${ep.title} ${ep.podcastTitle} ${ep.description || ""}`;
    const matchedMetadata = matchesAllTerms(metaText);

    const matchingSegments = ep.segments.filter((seg) =>
      matchesAllTerms(`${seg.speaker || ""} ${seg.text}`)
    );

    if (matchedMetadata || matchingSegments.length > 0) {
      localMatches.push({
        episode: ep,
        matchingSegments: matchingSegments.slice(0, 5),
        matchedMetadata,
      });
    }
  }

  // 2. Search global podcasts & episodes by topic or host/guest name via iTunes Search API
  const [rawPodcasts, rawEpisodes] = await Promise.all([
    fetchItunes<ItunesPodcastRaw>("podcast", query, 8),
    fetchItunes<ItunesEpisodeRaw>("podcastEpisode", query, 10),
  ]);

  const podcasts: PodcastSearchResult[] = rawPodcasts
    .filter((p) => Boolean(p.collectionName && p.feedUrl))
    .map((p) => ({
      collectionId: p.collectionId || Math.random(),
      title: p.collectionName || "Untitled Podcast",
      author: p.artistName || "Unknown Host",
      artworkUrl: p.artworkUrl600 || p.artworkUrl100,
      feedUrl: p.feedUrl,
      genre: p.primaryGenreName,
      trackCount: p.trackCount,
    }));

  const episodes: EpisodeSearchResult[] = rawEpisodes
    .filter((e) => Boolean(e.trackName && e.episodeUrl))
    .map((e) => ({
      trackId: e.trackId || Math.random(),
      guid: e.episodeGuid || e.episodeUrl || String(e.trackId),
      title: e.trackName || "Untitled Episode",
      podcastTitle: e.collectionName || "Podcast",
      description: pickFullestShowNotes(e.description, e.shortDescription),
      pubDate: e.releaseDate,
      durationSec: e.trackTimeMillis ? Math.round(e.trackTimeMillis / 1000) : undefined,
      artworkUrl: e.artworkUrl600 || e.artworkUrl160,
      audioUrl: e.episodeUrl,
      feedUrl: e.feedUrl,
    }));

  return NextResponse.json({
    query,
    localMatches,
    podcasts,
    episodes,
  });
}

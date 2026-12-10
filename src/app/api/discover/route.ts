import { NextRequest, NextResponse } from "next/server";
import type { PodcastSearchResult } from "../search/route";

export interface DiscoverCategory {
  id: string;
  label: string;
  term: string;
  genreId?: number;
}

export const DISCOVER_CATEGORIES: DiscoverCategory[] = [
  { id: "trending", label: "Trending", term: "top podcasts" },
  { id: "ai", label: "AI & Tech", term: "artificial intelligence technology", genreId: 1318 },
  { id: "business", label: "Business", term: "business startups investing", genreId: 1321 },
  { id: "news", label: "News & Politics", term: "daily news politics", genreId: 1489 },
  { id: "science", label: "Science", term: "science physics biology", genreId: 1533 },
  { id: "history", label: "History", term: "history", genreId: 1487 },
  { id: "society", label: "Society & Culture", term: "culture ideas interviews", genreId: 1324 },
  { id: "comedy", label: "Comedy", term: "comedy", genreId: 1303 },
  { id: "health", label: "Health", term: "health neuroscience fitness", genreId: 1512 },
];

interface ItunesRaw {
  collectionId?: number;
  collectionName?: string;
  artistName?: string;
  artworkUrl600?: string;
  artworkUrl100?: string;
  feedUrl?: string;
  primaryGenreName?: string;
  trackCount?: number;
}

async function fetchItunesCategory(term: string, genreId?: number, limit = 12): Promise<PodcastSearchResult[]> {
  const params = new URLSearchParams({
    media: "podcast",
    entity: "podcast",
    limit: String(limit),
    term,
  });
  if (genreId) params.set("genreId", String(genreId));

  try {
    const res = await fetch(`https://itunes.apple.com/search?${params.toString()}`, {
      headers: { "User-Agent": "Depthcasts/1.7 (+https://depthcasts.com)" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: ItunesRaw[] };
    return (data.results || [])
      .filter((p) => p.collectionId && p.collectionName && p.feedUrl)
      .map((p) => ({
        collectionId: p.collectionId!,
        title: p.collectionName!,
        author: p.artistName || "Unknown",
        artworkUrl: p.artworkUrl600 || p.artworkUrl100,
        feedUrl: p.feedUrl,
        genre: p.primaryGenreName,
        trackCount: p.trackCount,
      }));
  } catch {
    return [];
  }
}

async function fetchTrendingPodcasts(): Promise<PodcastSearchResult[]> {
  try {
    const chartRes = await fetch(
      "https://rss.applemarketingtools.com/api/v2/us/podcasts/top/12/podcasts.json",
      {
        headers: { "User-Agent": "Depthcasts/1.7 (+https://depthcasts.com)" },
        signal: AbortSignal.timeout(8_000),
      }
    );
    if (!chartRes.ok) {
      return fetchItunesCategory("podcast", undefined, 12);
    }
    const chartData = (await chartRes.json()) as {
      feed?: { results?: Array<{ id?: string }> };
    };
    const ids = (chartData.feed?.results || [])
      .map((r) => r.id)
      .filter((id): id is string => Boolean(id));
    if (ids.length === 0) {
      return fetchItunesCategory("podcast", undefined, 12);
    }
    const lookupRes = await fetch(
      `https://itunes.apple.com/lookup?id=${ids.join(",")}&entity=podcast`,
      {
        headers: { "User-Agent": "Depthcasts/1.7 (+https://depthcasts.com)" },
        signal: AbortSignal.timeout(8_000),
      }
    );
    if (!lookupRes.ok) {
      return fetchItunesCategory("podcast", undefined, 12);
    }
    const lookupData = (await lookupRes.json()) as { results?: ItunesRaw[] };
    return (lookupData.results || [])
      .filter((p) => p.collectionId && p.collectionName && p.feedUrl)
      .map((p) => ({
        collectionId: p.collectionId!,
        title: p.collectionName!,
        author: p.artistName || "Unknown",
        artworkUrl: p.artworkUrl600 || p.artworkUrl100,
        feedUrl: p.feedUrl,
        genre: p.primaryGenreName,
        trackCount: p.trackCount,
      }));
  } catch {
    return fetchItunesCategory("podcast", undefined, 12);
  }
}

export async function GET(request: NextRequest) {
  const categoryId = request.nextUrl.searchParams.get("category")?.trim().toLowerCase() || "trending";
  const tag = request.nextUrl.searchParams.get("tag")?.trim() || "";

  let podcasts: PodcastSearchResult[];
  if (tag) {
    podcasts = await fetchItunesCategory(tag, undefined, 12);
  } else if (categoryId === "trending") {
    podcasts = await fetchTrendingPodcasts();
  } else {
    const cat = DISCOVER_CATEGORIES.find((c) => c.id === categoryId) || DISCOVER_CATEGORIES[0];
    podcasts = await fetchItunesCategory(cat.term, cat.genreId, 12);
  }

  return NextResponse.json({
    category: categoryId,
    tag,
    categories: DISCOVER_CATEGORIES.map(({ id, label }) => ({ id, label })),
    podcasts,
  });
}

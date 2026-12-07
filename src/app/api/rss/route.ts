import { NextRequest, NextResponse } from "next/server";
import { XMLParser } from "fast-xml-parser";
import { parseItunesDurationToSec } from "@/lib/time";
import { RssFeedEpisode, RssFeedResult } from "@/lib/types";

interface RawTranscriptTag {
  "@_url"?: string;
  "@_type"?: string;
}

function asArray<T>(val: T | T[] | undefined): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function stripHtml(raw?: string): string | undefined {
  if (!raw) return undefined;
  return String(raw)
    .replace(/<\/?[^>]+(>|$)/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 320);
}

function pickBestTranscript(rawTag: RawTranscriptTag | RawTranscriptTag[] | undefined): {
  url?: string;
  type?: string;
} {
  const tags = asArray(rawTag).filter((t) => Boolean(t?.["@_url"]));
  if (tags.length === 0) return {};

  const score = (tag: RawTranscriptTag): number => {
    const type = (tag["@_type"] || "").toLowerCase();
    const url = (tag["@_url"] || "").toLowerCase();
    if (type.includes("vtt") || url.endsWith(".vtt")) return 100;
    if (type.includes("json") || url.endsWith(".json")) return 90;
    if (type.includes("srt") || url.endsWith(".srt")) return 80;
    if (type.includes("text/plain")) return 30;
    return 10;
  };

  tags.sort((a, b) => score(b) - score(a));
  return {
    url: tags[0]["@_url"],
    type: tags[0]["@_type"],
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { feedUrl?: string };
    const feedUrl = body.feedUrl?.trim();

    if (!feedUrl) {
      return NextResponse.json({ error: "Please provide a valid RSS feed URL." }, { status: 400 });
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(feedUrl);
      if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
        throw new Error("Invalid protocol");
      }
    } catch {
      return NextResponse.json({ error: "Invalid RSS feed URL. Must start with http:// or https://." }, { status: 400 });
    }

    const res = await fetch(parsedUrl.toString(), {
      headers: {
        "User-Agent": "Depthcasts/0.1 (+https://depthcasts.com)",
        Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
      },
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Failed to fetch RSS feed (HTTP ${res.status}).` },
        { status: 502 }
      );
    }

    const xml = await res.text();
    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: "@_",
      trimValues: true,
    });

    const doc = parser.parse(xml);
    const channel = doc?.rss?.channel;
    if (!channel) {
      return NextResponse.json(
        { error: "Could not find an RSS <channel> in that URL." },
        { status: 422 }
      );
    }

    const podcastTitle = String(channel.title || "Untitled Podcast");
    const podcastDescription = stripHtml(channel.description);
    const channelArtwork =
      channel["itunes:image"]?.["@_href"] ||
      channel.image?.url ||
      undefined;

    const rawItems = asArray(channel.item).slice(0, 30);
    const episodes: RssFeedEpisode[] = [];

    for (const item of rawItems) {
      const enclosure = Array.isArray(item.enclosure) ? item.enclosure[0] : item.enclosure;
      const audioUrl: string | undefined = enclosure?.["@_url"];
      if (!audioUrl) continue;

      const guidRaw =
        typeof item.guid === "object" && item.guid !== null
          ? item.guid["#text"]
          : item.guid;
      const guid = String(guidRaw || audioUrl);

      const transcript = pickBestTranscript(item["podcast:transcript"]);

      episodes.push({
        guid,
        title: String(item.title || "Untitled Episode"),
        description: stripHtml(item.description || item["itunes:summary"]),
        pubDate: item.pubDate ? String(item.pubDate) : undefined,
        durationSec: parseItunesDurationToSec(item["itunes:duration"]),
        artworkUrl: item["itunes:image"]?.["@_href"] || channelArtwork,
        audioUrl,
        transcriptUrl: transcript.url,
        transcriptType: transcript.type,
      });
    }

    const result: RssFeedResult = {
      podcastTitle,
      podcastDescription,
      artworkUrl: channelArtwork,
      feedUrl: parsedUrl.toString(),
      episodes,
    };

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to parse RSS feed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { XMLParser } from "fast-xml-parser";
import { updateCloudEpisodeDescription } from "@/lib/cloud-transcript-store";
import { pickFullestShowNotes, pickLongerDescription } from "@/lib/rss-utils";
import { episodeStore } from "@/lib/store";
import { parseItunesDurationToSec } from "@/lib/time";

function asArray<T>(val: T | T[] | undefined): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function norm(value?: string): string {
  return (value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

async function resolveFeedUrlByPodcastTitle(podcastTitle: string): Promise<string | null> {
  try {
    const url = new URL("https://itunes.apple.com/search");
    url.searchParams.set("media", "podcast");
    url.searchParams.set("entity", "podcast");
    url.searchParams.set("term", podcastTitle);
    url.searchParams.set("limit", "6");

    const res = await fetch(url.toString(), {
      headers: { "User-Agent": "Depthcasts/0.1 (+https://depthcasts.com)" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      results?: Array<{ collectionName?: string; feedUrl?: string }>;
    };
    const results = (data.results || []).filter((r) => Boolean(r.feedUrl));
    if (results.length === 0) return null;

    const targetNorm = norm(podcastTitle);
    const exact = results.find((r) => norm(r.collectionName) === targetNorm);
    if (exact?.feedUrl) return exact.feedUrl;

    const partial = results.find(
      (r) =>
        norm(r.collectionName).includes(targetNorm) || targetNorm.includes(norm(r.collectionName))
    );
    return partial?.feedUrl || results[0].feedUrl || null;
  } catch {
    return null;
  }
}

/**
 * POST /api/episodes/show-notes
 * Fetches complete, untruncated show notes directly from the podcast's RSS feed
 * for an episode (upgrading older cached episodes that had truncated previews).
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      episodeId?: string;
      podcastTitle?: string;
      title?: string;
      guid?: string;
      audioUrl?: string;
      feedUrl?: string;
    };

    const podcastTitle = body.podcastTitle?.trim() || "";
    const title = body.title?.trim() || "";
    const guid = body.guid?.trim() || "";
    const audioUrl = body.audioUrl?.trim() || "";

    if (!body.feedUrl && !podcastTitle) {
      return NextResponse.json(
        { error: "Provide either `feedUrl` or `podcastTitle`." },
        { status: 400 }
      );
    }

    let feedUrl = body.feedUrl?.trim() || "";
    if (!feedUrl && podcastTitle) {
      feedUrl = (await resolveFeedUrlByPodcastTitle(podcastTitle)) || "";
    }

    if (!feedUrl) {
      return NextResponse.json({ found: false });
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(feedUrl);
      if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
        throw new Error("Invalid protocol");
      }
    } catch {
      return NextResponse.json({ found: false });
    }

    const res = await fetch(parsedUrl.toString(), {
      headers: {
        "User-Agent": "Depthcasts/0.1 (+https://depthcasts.com)",
        Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
      },
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      return NextResponse.json({ found: false });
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
      return NextResponse.json({ found: false });
    }

    const targetTitleNorm = norm(title);
    const items = asArray(channel.item);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let matched: any = null;
    for (const item of items) {
      const enclosure = Array.isArray(item.enclosure) ? item.enclosure[0] : item.enclosure;
      const itemAudioUrl: string = enclosure?.["@_url"] ? String(enclosure["@_url"]).trim() : "";
      const guidRaw =
        typeof item.guid === "object" && item.guid !== null ? item.guid["#text"] : item.guid;
      const itemGuid = guidRaw ? String(guidRaw).trim() : "";
      const itemTitle = item.title ? String(item.title).trim() : "";

      if (
        (guid && itemGuid && itemGuid === guid) ||
        (audioUrl && itemAudioUrl && itemAudioUrl === audioUrl) ||
        (targetTitleNorm && norm(itemTitle) === targetTitleNorm)
      ) {
        matched = item;
        break;
      }
    }

    if (!matched && targetTitleNorm) {
      matched = items.find((item) => {
        const itemTitleNorm = norm(item.title ? String(item.title) : "");
        return (
          itemTitleNorm.length > 0 &&
          (itemTitleNorm.includes(targetTitleNorm) || targetTitleNorm.includes(itemTitleNorm))
        );
      });
    }

    if (!matched) {
      return NextResponse.json({ found: false, feedUrl: parsedUrl.toString() });
    }

    const fullDescription = pickFullestShowNotes(
      matched["content:encoded"],
      matched.description,
      matched["itunes:summary"]
    );

    if (!fullDescription) {
      return NextResponse.json({ found: false, feedUrl: parsedUrl.toString() });
    }

    // Upgrade cached local episode & cloud metadata so future opens already have complete notes
    if (body.episodeId) {
      const existing = await episodeStore.getById(body.episodeId);
      if (existing) {
        const upgraded = pickLongerDescription(fullDescription, existing.description);
        if (upgraded && upgraded !== existing.description) {
          await episodeStore.save({ ...existing, description: upgraded });
        }
      }
    }

    if (podcastTitle && title) {
      void updateCloudEpisodeDescription(podcastTitle, title, fullDescription);
    }

    return NextResponse.json({
      found: true,
      feedUrl: parsedUrl.toString(),
      description: fullDescription,
      pubDate: matched.pubDate ? String(matched.pubDate) : undefined,
      durationSec: parseItunesDurationToSec(matched["itunes:duration"]),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load complete show notes.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

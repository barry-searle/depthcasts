import { XMLParser } from "fast-xml-parser";
import { parseItunesDurationToSec } from "@/lib/time";
import { computeEpisodeId, episodeStore } from "@/lib/store";
import { lookupEpisodeInCloud } from "@/lib/cloud-transcript-store";
import { EpisodeRecord, RssFeedEpisode } from "@/lib/types";

function asArray<T>(val: T | T[] | undefined): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function cleanText(raw?: string): string | undefined {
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

export async function parseRssFeedDirect(feedUrl: string): Promise<{
  podcastTitle: string;
  description?: string;
  artworkUrl?: string;
  episodes: RssFeedEpisode[];
}> {
  const res = await fetch(feedUrl, {
    headers: {
      "User-Agent": "Depthcasts/0.1 (+https://depthcasts.com)",
      Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch RSS feed (HTTP ${res.status}).`);
  }
  const xml = await res.text();
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    trimValues: true,
  });
  const doc = parser.parse(xml);
  const channel = doc?.rss?.channel;
  if (!channel) throw new Error("Invalid RSS feed (no <channel> found).");

  const podcastTitle = String(channel.title || "Untitled Podcast");
  const description = cleanText(channel.description);
  const artworkUrl = channel["itunes:image"]?.["@_href"] || channel.image?.url || undefined;

  const episodes: RssFeedEpisode[] = [];
  for (const item of asArray(channel.item).slice(0, 20)) {
    const enclosure = Array.isArray(item.enclosure) ? item.enclosure[0] : item.enclosure;
    const audioUrl: string | undefined = enclosure?.["@_url"];
    if (!audioUrl) continue;
    const guidRaw =
      typeof item.guid === "object" && item.guid !== null ? item.guid["#text"] : item.guid;
    const guid = String(guidRaw || audioUrl);
    const rawTranscripts = asArray(item["podcast:transcript"]);
    const firstTranscript = rawTranscripts.find((t) => Boolean(t?.["@_url"]));

    episodes.push({
      guid,
      title: String(item.title || "Untitled Episode"),
      description: cleanText(item.description || item["itunes:summary"]),
      pubDate: item.pubDate ? String(item.pubDate) : undefined,
      durationSec: parseItunesDurationToSec(item["itunes:duration"]),
      artworkUrl: item["itunes:image"]?.["@_href"] || artworkUrl,
      audioUrl,
      transcriptUrl: firstTranscript?.["@_url"],
      transcriptType: firstTranscript?.["@_type"],
    });
  }

  return { podcastTitle, description, artworkUrl, episodes };
}

export async function hydrateFeedEpisode(
  ep: RssFeedEpisode,
  podcastTitle: string
): Promise<EpisodeRecord> {
  const id = computeEpisodeId(ep.guid, ep.audioUrl);
  const existing = await episodeStore.getById(id);
  if (existing && existing.segments.length > 0) return existing;

  const cloudHit = await lookupEpisodeInCloud(podcastTitle, ep.title);
  if (cloudHit && cloudHit.segments.length > 0) {
    const hydrated: EpisodeRecord = {
      id,
      guid: ep.guid,
      title: ep.title,
      podcastTitle,
      description: ep.description || cloudHit.metadata.description,
      pubDate: ep.pubDate || cloudHit.metadata.pubDate,
      durationSec: ep.durationSec || cloudHit.metadata.durationSec,
      artworkUrl: ep.artworkUrl || cloudHit.metadata.artworkUrl,
      audioUrl: ep.audioUrl,
      transcriptStatus: "ready",
      transcriptSource: "firestore_gcs",
      titleHash: cloudHit.metadata.titleHash,
      gcsTranscriptUri: cloudHit.metadata.gcsUri,
      segments: cloudHit.segments,
      ingestedAt: cloudHit.metadata.updatedAt || new Date().toISOString(),
    };
    return await episodeStore.save(hydrated);
  }

  const record: EpisodeRecord = {
    id,
    guid: ep.guid,
    title: ep.title,
    podcastTitle,
    description: ep.description,
    pubDate: ep.pubDate,
    durationSec: ep.durationSec,
    artworkUrl: ep.artworkUrl,
    audioUrl: ep.audioUrl,
    transcriptUrl: ep.transcriptUrl,
    transcriptStatus: "whisper_required",
    transcriptSource: "whisper_stub",
    segments: [],
    ingestedAt: new Date().toISOString(),
  };
  return await episodeStore.save(record);
}

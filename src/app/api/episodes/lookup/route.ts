import { NextRequest, NextResponse } from "next/server";
import {
  computeTitleHash,
  lookupEpisodeInCloud,
  updateCloudEpisodeDescription,
} from "@/lib/cloud-transcript-store";
import { pickLongerDescription } from "@/lib/rss-utils";
import { computeEpisodeId, episodeStore } from "@/lib/store";
import { EpisodeRecord } from "@/lib/types";

/**
 * POST /api/episodes/lookup
 * Hashes (podcastTitle, title) and checks Firestore for cached metadata + GCS link.
 * If found, downloads the transcript from GCS so no re-transcription is required.
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      episodeId?: string;
      guid?: string;
      podcastTitle?: string;
      title?: string;
      audioUrl?: string;
      artworkUrl?: string;
      description?: string;
      pubDate?: string;
      durationSec?: number;
    };

    const podcastTitle = body.podcastTitle?.trim() || "";
    const title = body.title?.trim() || "";

    if (!podcastTitle || !title) {
      return NextResponse.json(
        { error: "Both `podcastTitle` and `title` are required." },
        { status: 400 }
      );
    }

    const titleHash = computeTitleHash(podcastTitle, title);
    const cloudHit = await lookupEpisodeInCloud(podcastTitle, title);

    if (!cloudHit) {
      return NextResponse.json({ found: false, titleHash });
    }

    const existingLocal = body.episodeId
      ? await episodeStore.getById(body.episodeId)
      : null;

    const episodeId =
      existingLocal?.id ||
      body.episodeId ||
      cloudHit.metadata.episodeId ||
      computeEpisodeId(body.guid || cloudHit.metadata.guid, body.audioUrl || cloudHit.metadata.audioUrl);

    const fullerDescription = pickLongerDescription(
      body.description,
      existingLocal?.description,
      cloudHit.metadata.description
    );
    if (fullerDescription && fullerDescription !== cloudHit.metadata.description) {
      void updateCloudEpisodeDescription(podcastTitle, title, fullerDescription);
    }

    const hydrated: EpisodeRecord = {
      id: episodeId,
      guid: body.guid || existingLocal?.guid || cloudHit.metadata.guid,
      title: body.title || cloudHit.metadata.title,
      podcastTitle: body.podcastTitle || cloudHit.metadata.podcastTitle,
      description: fullerDescription,
      pubDate: body.pubDate || existingLocal?.pubDate || cloudHit.metadata.pubDate,
      durationSec: body.durationSec || existingLocal?.durationSec || cloudHit.metadata.durationSec,
      artworkUrl: body.artworkUrl || existingLocal?.artworkUrl || cloudHit.metadata.artworkUrl,
      audioUrl: body.audioUrl || existingLocal?.audioUrl || cloudHit.metadata.audioUrl,
      transcriptStatus: "ready",
      transcriptSource: "firestore_gcs",
      titleHash,
      gcsTranscriptUri: cloudHit.metadata.gcsUri,
      segments: cloudHit.segments,
      ingestedAt: cloudHit.metadata.updatedAt || new Date().toISOString(),
      isSample: existingLocal?.isSample,
    };

    await episodeStore.save(hydrated);

    return NextResponse.json({
      found: true,
      titleHash,
      gcsUri: cloudHit.metadata.gcsUri,
      episode: hydrated,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Cloud lookup failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

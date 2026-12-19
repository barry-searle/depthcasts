import { NextRequest, NextResponse } from "next/server";
import { computeEpisodeId, episodeStore } from "@/lib/store";
import { detectAndParseTranscript } from "@/lib/transcript-parser";
import {
  submitHappyScribeApiTranscription,
  tryFetchHappyScribePublicTranscript,
} from "@/lib/happyscribe";
import { getWhisperServiceBaseUrl } from "@/lib/whisper-client";
import {
  computeTitleHash,
  lookupEpisodeInCloud,
  saveEpisodeTranscriptToCloud,
  updateCloudEpisodeDescription,
} from "@/lib/cloud-transcript-store";
import { pickLongerDescription } from "@/lib/rss-utils";
import { EpisodeRecord } from "@/lib/types";

interface IngestRequestBody {
  guid?: string;
  audioUrl?: string;
  transcriptUrl?: string;
  transcriptType?: string;
  title?: string;
  podcastTitle?: string;
  description?: string;
  pubDate?: string;
  durationSec?: number;
  artworkUrl?: string;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as IngestRequestBody;
    const { guid, audioUrl, transcriptUrl, transcriptType } = body;

    if (!guid && !audioUrl) {
      return NextResponse.json(
        { error: "Request must include at least `guid` or `audioUrl`." },
        { status: 400 }
      );
    }

    const id = computeEpisodeId(guid, audioUrl);
    const titleHash =
      body.podcastTitle && body.title
        ? computeTitleHash(body.podcastTitle, body.title)
        : undefined;

    // Deterministic deduplication: return cached episode immediately if already ingested with ready transcript
    const existing = await episodeStore.getById(id);
    if (existing && existing.transcriptStatus === "ready" && existing.segments.length > 0) {
      const fullerDescription = pickLongerDescription(body.description, existing.description);
      if (fullerDescription && fullerDescription !== existing.description) {
        const upgraded = await episodeStore.save({
          ...existing,
          description: fullerDescription,
        });
        if (upgraded.podcastTitle && upgraded.title) {
          void updateCloudEpisodeDescription(
            upgraded.podcastTitle,
            upgraded.title,
            fullerDescription
          );
        }
        return NextResponse.json({
          episode: upgraded,
          cached: true,
          status: upgraded.transcriptStatus,
        });
      }
      return NextResponse.json({
        episode: existing,
        cached: true,
        status: existing.transcriptStatus,
      });
    }

    // Tier 0: Check Firestore (by hash of podcastTitle + title) and fetch transcript from GCS
    if (body.podcastTitle && body.title) {
      const cloudHit = await lookupEpisodeInCloud(body.podcastTitle, body.title);
      if (cloudHit && cloudHit.segments.length > 0) {
        const fullerDescription = pickLongerDescription(
          body.description,
          cloudHit.metadata.description
        );
        if (fullerDescription && fullerDescription !== cloudHit.metadata.description) {
          void updateCloudEpisodeDescription(body.podcastTitle, body.title, fullerDescription);
        }
        const record: EpisodeRecord = {
          id,
          guid: guid || audioUrl!,
          title: body.title,
          podcastTitle: body.podcastTitle,
          description: fullerDescription,
          pubDate: body.pubDate || cloudHit.metadata.pubDate,
          durationSec: body.durationSec || cloudHit.metadata.durationSec,
          artworkUrl: body.artworkUrl || cloudHit.metadata.artworkUrl,
          audioUrl: audioUrl || cloudHit.metadata.audioUrl,
          transcriptStatus: "ready",
          transcriptSource: "firestore_gcs",
          titleHash: cloudHit.metadata.titleHash,
          gcsTranscriptUri: cloudHit.metadata.gcsUri,
          segments: cloudHit.segments,
          ingestedAt: cloudHit.metadata.updatedAt || new Date().toISOString(),
        };
        const saved = await episodeStore.save(record);
        return NextResponse.json({
          episode: saved,
          cached: true,
          status: "ready",
          provider: "firestore_gcs",
        });
      }
    }

    // Tier 1: RSS <podcast:transcript> URL (.vtt, .srt, or .json)
    if (transcriptUrl) {
      const transcriptRes = await fetch(transcriptUrl, {
        headers: {
          "User-Agent": "Depthcasts/0.1 (+https://depthcasts.com)",
        },
        signal: AbortSignal.timeout(15_000),
      });

      if (transcriptRes.ok) {
        const rawTranscript = await transcriptRes.text();
        const contentType =
          transcriptRes.headers.get("content-type") || transcriptType || transcriptUrl;
        const { source, segments } = detectAndParseTranscript(
          rawTranscript,
          `${transcriptUrl} ${contentType}`
        );

        if (segments.length > 0) {
          const record: EpisodeRecord = {
            id,
            guid: guid || audioUrl!,
            title: body.title || "Untitled Episode",
            podcastTitle: body.podcastTitle || "Podcast Feed",
            description: body.description,
            pubDate: body.pubDate,
            durationSec: body.durationSec,
            artworkUrl: body.artworkUrl,
            audioUrl: audioUrl || "",
            transcriptUrl,
            transcriptStatus: "ready",
            transcriptSource: source,
            segments,
            ingestedAt: new Date().toISOString(),
          };

          const cloudSaved = await saveEpisodeTranscriptToCloud(record);
          if (cloudSaved) {
            record.titleHash = cloudSaved.titleHash;
            record.gcsTranscriptUri = cloudSaved.gcsUri;
          } else if (titleHash) {
            record.titleHash = titleHash;
          }

          const saved = await episodeStore.save(record);

          return NextResponse.json({
            episode: saved,
            cached: false,
            status: "ready",
            provider: "rss_transcript",
          });
        }
      }
    }

    // Tier 2a: Try Happy Scribe public podcast transcript directory before Whisper
    const happyScribePublic = await tryFetchHappyScribePublicTranscript(
      body.podcastTitle,
      body.title
    );
    if (happyScribePublic && happyScribePublic.segments.length > 0) {
      const record: EpisodeRecord = {
        id,
        guid: guid || audioUrl!,
        title: body.title || "Untitled Episode",
        podcastTitle: body.podcastTitle || "Podcast Feed",
        description: body.description,
        pubDate: body.pubDate,
        durationSec: body.durationSec,
        artworkUrl: body.artworkUrl,
        audioUrl: audioUrl || "",
        transcriptUrl: happyScribePublic.publicUrl,
        happyScribePublicUrl: happyScribePublic.publicUrl,
        transcriptStatus: "ready",
        transcriptSource: "happyscribe_public",
        segments: happyScribePublic.segments,
        ingestedAt: new Date().toISOString(),
      };

      await episodeStore.save(record);

      return NextResponse.json({
        episode: record,
        cached: false,
        status: "ready",
        provider: "happyscribe_public",
      });
    }

    // Tier 2b: Try Happy Scribe REST API (if HAPPYSCRIBE_API_KEY is configured) before Whisper
    let happyScribeApiError: string | null = null;
    if (audioUrl && process.env.HAPPYSCRIBE_API_KEY?.trim()) {
      try {
        const submission = await submitHappyScribeApiTranscription({
          audioUrl,
          title: body.title || "Untitled Episode",
        });
        if (submission) {
          const record: EpisodeRecord = {
            id,
            guid: guid || audioUrl,
            title: body.title || "Untitled Episode",
            podcastTitle: body.podcastTitle || "Podcast Feed",
            description: body.description,
            pubDate: body.pubDate,
            durationSec: body.durationSec,
            artworkUrl: body.artworkUrl,
            audioUrl,
            transcriptStatus: "happyscribe_pending",
            transcriptSource: "happyscribe_api",
            happyScribeTranscriptionId: submission.transcriptionId,
            segments: [],
            ingestedAt: new Date().toISOString(),
          };

          await episodeStore.save(record);

          return NextResponse.json(
            {
              episode: record,
              cached: false,
              status: "happyscribe_pending",
              provider: "happyscribe_api",
              happyScribe: {
                transcriptionId: submission.transcriptionId,
                state: submission.state,
                pollUrl: `/api/episodes/happyscribe?episodeId=${encodeURIComponent(id)}`,
                message:
                  "Submitted episode audio to Happy Scribe for transcription. Poll status to load synced timestamps once ready.",
              },
            },
            { status: 202 }
          );
        }
      } catch (err) {
        happyScribeApiError =
          err instanceof Error ? err.message : "Happy Scribe API submission failed.";
      }
    }

    // Tier 3: Fall back to self-hosted Cloud Run Whisper
    const whisperBaseUrl = getWhisperServiceBaseUrl();
    const whisperEndpoint = whisperBaseUrl
      ? `${whisperBaseUrl}/v1/transcribe`
      : "https://whisper-transcriber.run.app/v1/transcribe";
    const happyScribeNote = happyScribeApiError
      ? `Happy Scribe API failed (${happyScribeApiError}).`
      : process.env.HAPPYSCRIBE_API_KEY?.trim()
        ? "No public Happy Scribe transcript was found."
        : "No public Happy Scribe transcript was found.";

    const record: EpisodeRecord = {
      id,
      guid: guid || audioUrl!,
      title: body.title || "Untitled Episode",
      podcastTitle: body.podcastTitle || "Podcast Feed",
      description: body.description,
      pubDate: body.pubDate,
      durationSec: body.durationSec,
      artworkUrl: body.artworkUrl,
      audioUrl: audioUrl || "",
      transcriptStatus: "whisper_required",
      transcriptSource: "whisper_stub",
      whisperFallbackMessage: whisperBaseUrl
        ? `No <podcast:transcript> tag was found in the RSS feed. Click "Transcribe with Whisper" to run your private Cloud Run Whisper service.`
        : `No <podcast:transcript> tag was found in the RSS feed. Checked Happy Scribe first: ${happyScribeNote} Falling back to Cloud Run Whisper (${whisperEndpoint}).`,
      segments: [],
      ingestedAt: new Date().toISOString(),
    };

    await episodeStore.save(record);

    return NextResponse.json(
      {
        episode: record,
        cached: false,
        status: "whisper_required",
        provider: "whisper_fallback",
        happyScribeChecked: true,
        whisperFallback: {
          queued: false,
          endpoint: whisperEndpoint,
          audioUrl: record.audioUrl,
          message: record.whisperFallbackMessage,
        },
      },
      { status: 202 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to ingest episode.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

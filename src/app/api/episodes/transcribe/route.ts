import { NextRequest } from "next/server";
import { episodeStore } from "@/lib/store";
import {
  getWhisperServiceBaseUrl,
  openCloudRunWhisperStream,
} from "@/lib/whisper-client";
import {
  deleteTranscriptionCheckpoint,
  loadTranscriptionCheckpoint,
  lookupEpisodeInCloud,
  saveEpisodeTranscriptToCloud,
  saveTranscriptionCheckpoint,
} from "@/lib/cloud-transcript-store";
import { ADMIN_SESSION_COOKIE, parseSignedSessionToken } from "@/lib/admin-auth";
import { INITIAL_ADMIN_EMAIL } from "@/lib/admin-store";
import {
  buildCurrentPoolShapeSnapshot,
  upsertTranscriptionJob,
} from "@/lib/transcription-jobs";
import { logAdminEvent } from "@/lib/admin-logs";
import { formatTimeMs } from "@/lib/time";
import { TranscriptSegment } from "@/lib/types";

export const maxDuration = 300;

export async function POST(request: NextRequest) {
  let body: {
    episodeId?: string;
    language?: string;
    episode?: {
      id?: string;
      guid?: string;
      title?: string;
      podcastTitle?: string;
      description?: string;
      pubDate?: string;
      durationSec?: number;
      artworkUrl?: string;
      audioUrl?: string;
    };
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON payload." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const episodeId = body.episodeId?.trim();
  if (!episodeId) {
    return new Response(JSON.stringify({ error: "`episodeId` is required." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  let episode = await episodeStore.getById(episodeId);
  if (!episode && body.episode?.audioUrl) {
    // Hydrate newly queued episode on stateless Cloud Run instances
    episode = await episodeStore.save({
      id: episodeId,
      guid: body.episode.guid || body.episode.audioUrl,
      title: body.episode.title || "Untitled Episode",
      podcastTitle: body.episode.podcastTitle || "Podcast",
      description: body.episode.description,
      pubDate: body.episode.pubDate,
      durationSec: body.episode.durationSec,
      artworkUrl: body.episode.artworkUrl,
      audioUrl: body.episode.audioUrl,
      transcriptStatus: "whisper_required",
      segments: [],
      ingestedAt: new Date().toISOString(),
    });
  }
  if (!episode) {
    return new Response(JSON.stringify({ error: `Episode "${episodeId}" not found.` }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!episode.audioUrl) {
    return new Response(JSON.stringify({ error: "Episode has no audioUrl to transcribe." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!getWhisperServiceBaseUrl()) {
    return new Response(
      JSON.stringify({ error: "WHISPER_SERVICE_URL is not configured in .env.local." }),
      { status: 503, headers: { "Content-Type": "application/json" } }
    );
  }

  const session = parseSignedSessionToken(
    request.cookies.get(ADMIN_SESSION_COOKIE)?.value
  );
  const requestedBy = session?.email || INITIAL_ADMIN_EMAIL;

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let streamClosed = false;
      const safeClose = () => {
        if (streamClosed) return;
        streamClosed = true;
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };
      const send = (payload: Record<string, unknown>) => {
        if (streamClosed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          streamClosed = true;
        }
      };

      const collected: TranscriptSegment[] = [];
      let knownDurationSec = episode.durationSec || 0;

      try {
        if (episode.transcriptStatus === "ready" && episode.segments.length > 0) {
          await upsertTranscriptionJob({
            episodeId: episode.id,
            podcastTitle: episode.podcastTitle,
            episodeTitle: episode.title,
            durationSec: knownDurationSec,
            status: "completed",
            statusMessage: `Loaded from local cache (${episode.segments.length} segments)`,
            progressPct: 100,
            segmentCount: episode.segments.length,
            requestedBy,
            appendEvent: `Loaded from local cache (${episode.segments.length} segments)`,
          }).catch(() => {});
          send({ event: "done", cached: true, episode });
          return;
        }

        // Check Firestore + GCS cache by SHA-256(podcastTitle + episodeTitle) before invoking Whisper
        send({ event: "status", message: "Checking Firestore & GCS transcript cache..." });
        const cloudHit = await lookupEpisodeInCloud(episode.podcastTitle, episode.title);
        if (cloudHit && cloudHit.segments.length > 0) {
          const hydrated = {
            ...episode,
            transcriptStatus: "ready" as const,
            transcriptSource: "firestore_gcs" as const,
            titleHash: cloudHit.metadata.titleHash,
            gcsTranscriptUri: cloudHit.metadata.gcsUri,
            whisperFallbackMessage: undefined,
            segments: cloudHit.segments,
          };
          await episodeStore.save(hydrated);
          await upsertTranscriptionJob({
            episodeId: episode.id,
            podcastTitle: episode.podcastTitle,
            episodeTitle: episode.title,
            durationSec: knownDurationSec || cloudHit.metadata.durationSec || 0,
            status: "completed",
            statusMessage: `Loaded from Firestore & GCS cache (${hydrated.segments.length} segments)`,
            progressPct: 100,
            segmentCount: hydrated.segments.length,
            requestedBy,
            appendEvent: `Loaded from Firestore & GCS cache (${hydrated.segments.length} segments)`,
          }).catch(() => {});
          send({
            event: "done",
            cached: true,
            provider: "firestore_gcs",
            episode: hydrated,
          });
          return;
        }

        // Check for a saved GCS checkpoint from a stalled/failed previous run
        let startOffsetSec = 0;
        const checkpoint = await loadTranscriptionCheckpoint(episode.id);
        if (checkpoint && checkpoint.segments.length > 0 && checkpoint.checkpointSec > 1) {
          startOffsetSec = checkpoint.checkpointSec;
          collected.push(...checkpoint.segments);
          send({
            event: "status",
            message: `Found checkpoint at ${formatTimeMs(startOffsetSec * 1000)} (${checkpoint.segments.length} segments) — resuming from there...`,
          });
          for (const seg of checkpoint.segments) {
            send({
              event: "segment",
              segment: seg,
              durationSec: knownDurationSec,
            });
          }
        }

        const poolShape = await buildCurrentPoolShapeSnapshot();
        const isResume = startOffsetSec > 1;
        const poolSummaryText = `${poolShape.activeNodes}/${poolShape.maxNodes} nodes (min ${poolShape.minNodes}) · ${poolShape.cpuCount} vCPU · ${poolShape.memoryGi} GiB · ${poolShape.accelerator.toUpperCase()} · ${poolShape.modelSize}`;

        send({
          event: "status",
          message: isResume
            ? `Resuming from ${formatTimeMs(startOffsetSec * 1000)} on ${poolShape.mode === "local" ? "Local" : "Cloud Run"} Whisper...`
            : "Authenticating with private Cloud Run Whisper...",
        });

        await upsertTranscriptionJob({
          episodeId: episode.id,
          podcastTitle: episode.podcastTitle,
          episodeTitle: episode.title,
          durationSec: knownDurationSec,
          status: "transcribing",
          statusMessage: isResume
            ? `Resuming from ${formatTimeMs(startOffsetSec * 1000)} (${poolSummaryText})`
            : `Starting transcription (${poolSummaryText})`,
          progressPct:
            isResume && knownDurationSec > 0
              ? Math.min(95, Math.round((startOffsetSec / knownDurationSec) * 100))
              : 2,
          segmentCount: collected.length,
          checkpointSec: startOffsetSec > 0 ? startOffsetSec : undefined,
          checkpointSegmentCount: collected.length > 0 ? collected.length : undefined,
          resumedFromSec: isResume ? startOffsetSec : undefined,
          poolShapeAtStart: poolShape,
          requestedBy,
          appendEvent: isResume
            ? `Resumed from checkpoint ${formatTimeMs(startOffsetSec * 1000)} — Pool: ${poolSummaryText}`
            : `Started transcription — Pool: ${poolSummaryText}`,
        }).catch(() => {});

        await logAdminEvent({
          category: "job",
          eventType: isResume ? "job_resumed" : "job_started",
          severity: "INFO",
          message: isResume
            ? `Resumed "${episode.title}" from ${formatTimeMs(startOffsetSec * 1000)} (${collected.length} cached segments) — Pool: ${poolSummaryText}`
            : `Started "${episode.title}" (${episode.podcastTitle}) — Pool: ${poolSummaryText}`,
          episodeId: episode.id,
          podcastTitle: episode.podcastTitle,
          episodeTitle: episode.title,
          requestedBy,
          poolShape,
          details: {
            startOffsetSec,
            existingSegments: collected.length,
          },
        });

        const upstream = await openCloudRunWhisperStream({
          audioUrl: episode.audioUrl,
          language: body.language || "en",
          startOffsetSec,
        });

        const reader = upstream.body!.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let lastJobProgressUpdate = 0;
        let lastCheckpointSave = Date.now();

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;

            try {
              const evt = JSON.parse(line) as {
                event?: string;
                message?: string;
                segment?: TranscriptSegment;
                durationSec?: number;
                processingSec?: number;
                wordCount?: number;
                secPer1000Words?: number;
                costPer1000WordsUsd?: number;
                model?: string;
                error?: string;
              };

              if (evt.event === "status" && evt.message) {
                upsertTranscriptionJob({
                  episodeId: episode.id,
                  podcastTitle: episode.podcastTitle,
                  episodeTitle: episode.title,
                  durationSec: knownDurationSec,
                  status: "transcribing",
                  statusMessage: evt.message,
                  requestedBy,
                  appendEvent: evt.message,
                }).catch(() => {});
                send(evt);
              } else if (evt.event === "meta" && evt.durationSec) {
                knownDurationSec = evt.durationSec;
                upsertTranscriptionJob({
                  episodeId: episode.id,
                  podcastTitle: episode.podcastTitle,
                  episodeTitle: episode.title,
                  durationSec: knownDurationSec,
                  status: "transcribing",
                  statusMessage: `Running Whisper (${evt.model || "base.en"}) on ${Math.round(knownDurationSec / 60)} min audio...`,
                  requestedBy,
                  appendEvent: `Audio duration detected (${Math.round(knownDurationSec)}s) — decoding speech segments`,
                }).catch(() => {});
                send(evt);
              } else if (evt.event === "segment" && evt.segment) {
                collected.push(evt.segment);
                if (evt.durationSec) knownDurationSec = evt.durationSec;
                const nowMs = Date.now();

                // Save durable GCS checkpoint every 20s so a stall/restart never loses progress
                if (nowMs - lastCheckpointSave > 20_000) {
                  lastCheckpointSave = nowMs;
                  const snapshot = [...collected];
                  saveTranscriptionCheckpoint(episode.id, snapshot)
                    .then((cp) => {
                      if (cp) {
                        upsertTranscriptionJob({
                          episodeId: episode.id,
                          podcastTitle: episode.podcastTitle,
                          episodeTitle: episode.title,
                          durationSec: knownDurationSec,
                          status: "transcribing",
                          checkpointSec: cp.checkpointSec,
                          checkpointSegmentCount: snapshot.length,
                          requestedBy,
                        }).catch(() => {});
                      }
                    })
                    .catch(() => {});
                }

                if (nowMs - lastJobProgressUpdate > 5_000 && knownDurationSec > 0) {
                  lastJobProgressUpdate = nowMs;
                  const pct = Math.min(
                    99,
                    Math.round((evt.segment.endMs / 1000 / knownDurationSec) * 100)
                  );
                  upsertTranscriptionJob({
                    episodeId: episode.id,
                    podcastTitle: episode.podcastTitle,
                    episodeTitle: episode.title,
                    durationSec: knownDurationSec,
                    status: "transcribing",
                    statusMessage: `Transcribing (${pct}% · ${collected.length} segments)`,
                    progressPct: pct,
                    segmentCount: collected.length,
                    lastSegmentText: evt.segment.text,
                    lastSegmentMs: evt.segment.startMs,
                    requestedBy,
                  }).catch(() => {});
                }
                send(evt);
              } else if (evt.event === "done") {
                const updated = {
                  ...episode,
                  transcriptStatus: "ready" as const,
                  transcriptSource: "whisper" as const,
                  whisperFallbackMessage: undefined,
                  segments: collected,
                };
                send({
                  event: "status",
                  message: "Saving transcript to GCS and metadata to Firestore...",
                });
                const cloudSaved = await saveEpisodeTranscriptToCloud(updated);
                if (cloudSaved) {
                  updated.titleHash = cloudSaved.titleHash;
                  updated.gcsTranscriptUri = cloudSaved.gcsUri;
                }
                await episodeStore.save(updated);
                await deleteTranscriptionCheckpoint(episode.id);

                const totalWords = collected.reduce(
                  (acc, s) => acc + s.text.split(/\s+/).filter(Boolean).length,
                  0
                );

                const finishedJob = await upsertTranscriptionJob({
                  episodeId: episode.id,
                  podcastTitle: episode.podcastTitle,
                  episodeTitle: episode.title,
                  durationSec: knownDurationSec || episode.durationSec || 0,
                  status: "completed",
                  statusMessage: `Completed ${collected.length} segments (${totalWords} words) in ${evt.processingSec ?? 0}s`,
                  progressPct: 100,
                  segmentCount: collected.length,
                  requestedBy,
                  processingSec: evt.processingSec,
                  wordCount: totalWords,
                  secPer1000Words: evt.secPer1000Words,
                  costPer1000WordsUsd: evt.costPer1000WordsUsd,
                  appendEvent: `Completed & saved to GCS (${collected.length} segments, ${evt.secPer1000Words ?? "?"}s / 1k words)`,
                }).catch(() => null);

                await logAdminEvent({
                  category: "job",
                  eventType: "job_completed",
                  severity: "INFO",
                  message: `Completed "${episode.title}" (${collected.length} segments, ${totalWords} words in ${evt.processingSec ?? 0}s, ${evt.secPer1000Words ?? "?"}s / 1k words, cost $${(finishedJob?.actualCostUsd ?? finishedJob?.estimatedCostUsd ?? 0).toFixed(4)})`,
                  episodeId: episode.id,
                  podcastTitle: episode.podcastTitle,
                  episodeTitle: episode.title,
                  requestedBy,
                  poolShape,
                  details: {
                    segmentCount: collected.length,
                    wordCount: totalWords,
                    processingSec: evt.processingSec,
                    secPer1000Words: evt.secPer1000Words,
                    costPer1000WordsUsd: evt.costPer1000WordsUsd,
                    actualCostUsd: finishedJob?.actualCostUsd,
                    gcsUri: cloudSaved?.gcsUri,
                  },
                });

                // Always write a normalized benchmark entry to Firestore admin_logs so
                // Local Mac, Cloud Run CPU, and Cloud Run GPU can be compared side-by-side.
                const secPer1k =
                  typeof evt.secPer1000Words === "number"
                    ? evt.secPer1000Words
                    : totalWords > 0 && typeof evt.processingSec === "number"
                      ? Number(((evt.processingSec / totalWords) * 1000).toFixed(3))
                      : 0;
                const costUsd = finishedJob?.actualCostUsd ?? finishedJob?.estimatedCostUsd ?? 0;
                const costPer1k =
                  typeof evt.costPer1000WordsUsd === "number"
                    ? evt.costPer1000WordsUsd
                    : totalWords > 0
                      ? Number(((costUsd / totalWords) * 1000).toFixed(6))
                      : 0;

                await logAdminEvent({
                  category: "benchmark",
                  eventType: "whisper_benchmark",
                  severity: "INFO",
                  message: `Benchmark (${poolShape.mode === "local" ? "LOCAL" : "CLOUD RUN"} · ${poolShape.accelerator.toUpperCase()} · ${poolShape.modelSize}): ${totalWords.toLocaleString()} words in ${evt.processingSec ?? 0}s — ${secPer1k.toFixed(2)}s / 1,000 words · $${costPer1k.toFixed(6)} / 1,000 words`,
                  episodeId: episode.id,
                  podcastTitle: episode.podcastTitle,
                  episodeTitle: episode.title,
                  requestedBy,
                  poolShape,
                  details: {
                    mode: poolShape.mode,
                    accelerator: poolShape.accelerator,
                    modelSize: poolShape.modelSize,
                    cpuCount: poolShape.cpuCount,
                    memoryGi: poolShape.memoryGi,
                    wordCount: totalWords,
                    processingSec: evt.processingSec,
                    secPer1000Words: secPer1k,
                    actualCostUsd: costUsd,
                    costPer1000WordsUsd: costPer1k,
                  },
                });

                send({
                  event: "done",
                  episode: updated,
                  processingSec: evt.processingSec,
                  model: evt.model,
                  gcsUri: cloudSaved?.gcsUri,
                });
              } else if (evt.event === "error") {
                const cp = await saveTranscriptionCheckpoint(episode.id, collected);
                await upsertTranscriptionJob({
                  episodeId: episode.id,
                  podcastTitle: episode.podcastTitle,
                  episodeTitle: episode.title,
                  durationSec: knownDurationSec || episode.durationSec || 0,
                  status: "failed",
                  statusMessage: evt.error || "Whisper transcription failed.",
                  checkpointSec: cp?.checkpointSec,
                  checkpointSegmentCount: collected.length > 0 ? collected.length : undefined,
                  requestedBy,
                  error: evt.error || "Whisper transcription failed.",
                  appendEvent: `Error: ${evt.error || "Whisper transcription failed."}${
                    cp ? ` (checkpoint saved at ${formatTimeMs(cp.checkpointSec * 1000)})` : ""
                  }`,
                }).catch(() => {});

                await logAdminEvent({
                  category: "job",
                  eventType: "job_failed",
                  severity: "ERROR",
                  message: `Failed "${episode.title}": ${evt.error || "Whisper error"}${
                    cp ? ` (checkpoint saved at ${formatTimeMs(cp.checkpointSec * 1000)})` : ""
                  }`,
                  episodeId: episode.id,
                  podcastTitle: episode.podcastTitle,
                  episodeTitle: episode.title,
                  requestedBy,
                  poolShape,
                  details: { checkpointSec: cp?.checkpointSec, error: evt.error },
                });

                send({ event: "error", error: evt.error || "Whisper transcription failed." });
              } else {
                send(evt);
              }
            } catch {
              // Ignore malformed line
            }
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Whisper transcription failed.";
        const cp = await saveTranscriptionCheckpoint(episode.id, collected);
        await upsertTranscriptionJob({
          episodeId: episode.id,
          podcastTitle: episode.podcastTitle,
          episodeTitle: episode.title,
          durationSec: knownDurationSec || episode.durationSec || 0,
          status: "failed",
          statusMessage: message,
          checkpointSec: cp?.checkpointSec,
          checkpointSegmentCount: collected.length > 0 ? collected.length : undefined,
          requestedBy,
          error: message,
          appendEvent: `Error: ${message}${
            cp ? ` (checkpoint saved at ${formatTimeMs(cp.checkpointSec * 1000)})` : ""
          }`,
        }).catch(() => {});

        await logAdminEvent({
          category: "job",
          eventType: "job_failed",
          severity: "ERROR",
          message: `Failed "${episode.title}": ${message}${
            cp ? ` (checkpoint saved at ${formatTimeMs(cp.checkpointSec * 1000)})` : ""
          }`,
          episodeId: episode.id,
          podcastTitle: episode.podcastTitle,
          episodeTitle: episode.title,
          requestedBy,
          details: { checkpointSec: cp?.checkpointSec, error: message },
        });

        send({ event: "error", error: message });
      } finally {
        safeClose();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

import { NextRequest, NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE, parseSignedSessionToken } from "@/lib/admin-auth";
import { INITIAL_ADMIN_EMAIL } from "@/lib/admin-store";
import { upsertTranscriptionJob } from "@/lib/transcription-jobs";
import { logAdminEvent } from "@/lib/admin-logs";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      episodeId?: string;
      podcastTitle?: string;
      episodeTitle?: string;
      durationSec?: number;
      userPaidUsd?: number;
      requestedBy?: string;
    };

    if (!body.episodeId) {
      return NextResponse.json({ error: "`episodeId` is required." }, { status: 400 });
    }

    const session = parseSignedSessionToken(
      request.cookies.get(ADMIN_SESSION_COOKIE)?.value
    );
    const requestedBy = session?.email || body.requestedBy || INITIAL_ADMIN_EMAIL;

    const job = await upsertTranscriptionJob({
      episodeId: body.episodeId,
      podcastTitle: body.podcastTitle || "Unknown Podcast",
      episodeTitle: body.episodeTitle || "Untitled Episode",
      durationSec: body.durationSec || 0,
      status: "queued",
      statusMessage: "Queued in Next Up — waiting for Whisper worker...",
      progressPct: 0,
      requestedBy,
      userPaidUsd: typeof body.userPaidUsd === "number" ? body.userPaidUsd : 0,
      appendEvent: `Queued by ${requestedBy}`,
    });

    await logAdminEvent({
      category: "job",
      eventType: "job_queued",
      severity: "INFO",
      message: `Queued "${job.episodeTitle}" (${job.podcastTitle}) by ${requestedBy} — est. cost $${job.estimatedCostUsd.toFixed(4)}`,
      episodeId: job.episodeId,
      podcastTitle: job.podcastTitle,
      episodeTitle: job.episodeTitle,
      requestedBy,
      details: {
        durationSec: job.durationSec,
        userPaidUsd: job.userPaidUsd,
        estimatedCostUsd: job.estimatedCostUsd,
      },
    });

    return NextResponse.json({ job }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to record queued job.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const episodeId = request.nextUrl.searchParams.get("episodeId")?.trim();
  if (!episodeId) {
    return NextResponse.json({ error: "`episodeId` is required." }, { status: 400 });
  }
  try {
    const job = await upsertTranscriptionJob({
      episodeId,
      podcastTitle: "",
      episodeTitle: "",
      status: "cancelled",
    });
    return NextResponse.json({ job });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to cancel job.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

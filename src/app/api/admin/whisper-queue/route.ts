import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import {
  detectAndMarkStaleJobs,
  getTranscriptionJob,
  listTranscriptionJobs,
} from "@/lib/transcription-jobs";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  // Automatically detect and mark any stale jobs whose heartbeat timed out
  await detectAndMarkStaleJobs();

  const episodeId = request.nextUrl.searchParams.get("episodeId")?.trim();
  if (episodeId) {
    const job = await getTranscriptionJob(episodeId);
    if (!job) {
      return NextResponse.json({ error: "Job not found." }, { status: 404 });
    }
    return NextResponse.json({ job });
  }

  const jobs = await listTranscriptionJobs();

  let queuedCount = 0;
  let transcribingCount = 0;
  let stalledCount = 0;
  let completedCount = 0;
  let failedCount = 0;
  let totalUserPaidUsd = 0;
  let totalEstimatedCostUsd = 0;
  let totalActualCostUsd = 0;

  for (const job of jobs) {
    if (job.status === "queued") queuedCount++;
    else if (job.status === "transcribing") transcribingCount++;
    else if (job.status === "stalled") stalledCount++;
    else if (job.status === "completed") completedCount++;
    else if (job.status === "failed") failedCount++;

    totalUserPaidUsd += job.userPaidUsd || 0;
    totalEstimatedCostUsd += job.estimatedCostUsd || 0;
    totalActualCostUsd +=
      typeof job.actualCostUsd === "number" ? job.actualCostUsd : job.estimatedCostUsd || 0;
  }

  return NextResponse.json({
    jobs,
    summary: {
      totalJobs: jobs.length,
      queuedCount,
      transcribingCount,
      stalledCount,
      completedCount,
      failedCount,
      totalUserPaidUsd: Number(totalUserPaidUsd.toFixed(4)),
      totalEstimatedCostUsd: Number(totalEstimatedCostUsd.toFixed(5)),
      totalActualCostUsd: Number(totalActualCostUsd.toFixed(5)),
      netMarginUsd: Number((totalUserPaidUsd - totalActualCostUsd).toFixed(5)),
    },
  });
}

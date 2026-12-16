import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import {
  EpisodeBookmark,
  ListeningSummaryResult,
  getSavedListeningSummary,
  listPodcastHotspots,
  listUserBookmarks,
  saveListeningSummary,
} from "@/lib/bookmark-store";
import { getEpisodeListeningHistory } from "@/lib/listening-history-store";
import { getUserPlaybackState } from "@/lib/playback-store";
import { episodeStore } from "@/lib/store";
import { formatTimeMs } from "@/lib/time";
import { EpisodeRecord } from "@/lib/types";
import { resolveRequestUserEmail } from "@/lib/user-library";

function buildTranscriptSample(episode: EpisodeRecord | null): string {
  if (!episode || episode.segments.length === 0) {
    return episode?.description || "(No transcript available for this episode.)";
  }
  const segs = episode.segments;
  const maxLines = 180;
  const step = Math.max(1, Math.ceil(segs.length / maxLines));
  const picked = segs.filter((_, i) => i % step === 0 || i === segs.length - 1);
  return picked
    .map((s) => `[${formatTimeMs(s.startMs)}] ${s.speaker ? `${s.speaker}: ` : ""}${s.text}`)
    .join("\n");
}

function buildFallbackSummary(
  episodeId: string,
  episode: EpisodeRecord | null,
  bookmarks: EpisodeBookmark[]
): ListeningSummaryResult {
  const unpacks = bookmarks.filter((b) => b.attribute === "Unpack");
  const title = episode?.title || bookmarks[0]?.episodeTitle || "Podcast Episode";
  const podcastTitle = episode?.podcastTitle || bookmarks[0]?.podcastTitle || "Podcast";

  const hasChallengeLanguage = unpacks.some((u) =>
    /disagree|hole|flaw|counter|weak|really|skeptic|problem|wrong|challenge|but|bias/i.test(
      `${u.question || ""} ${u.response || ""}`
    )
  );
  const verdict: ListeningSummaryResult["verdict"] =
    unpacks.length === 0
      ? "nuanced"
      : hasChallengeLanguage
        ? "poked_holes"
        : "validated";

  const verdictLabel =
    verdict === "poked_holes"
      ? "Poked Holes in the Thesis"
      : verdict === "validated"
        ? "Validated the Thesis"
        : "Explored & Nuanced the Thesis";

  const thesis =
    episode?.description?.trim() ||
    (episode?.segments.length
      ? `In "${title}", ${podcastTitle} explores ${episode.segments
          .slice(0, 3)
          .map((s) => s.text)
          .join(" ")
          .slice(0, 260)}...`
      : `"${title}" by ${podcastTitle} presents its core argument across the episode.`);

  const perspectiveShift =
    unpacks.length > 0
      ? `Across ${unpacks.length} Unpack question${unpacks.length === 1 ? "" : "s"}, you actively interrogated the hosts' claims—starting with "${unpacks[0].question?.slice(0, 120)}"—moving from passive listening to testing the underlying assumptions and tradeoffs.`
      : "You listened through the episode without logging Unpack Q&As yet. Add an Unpack question mid-episode to track how your perspective evolves.";

  const verdictExplanation =
    unpacks.length === 0
      ? "Ask an Unpack question while listening to test the host's thesis and surface where it holds up or breaks down."
      : verdict === "poked_holes"
        ? `Your questions surfaced key tension points and counter-arguments around ${unpacks
            .slice(0, 3)
            .map((u) => formatTimeMs(u.timestampMs))
            .join(", ")}, poking holes in the unstated assumptions behind the episode's central claim.`
        : `Your Q&A around ${unpacks
            .slice(0, 3)
            .map((u) => formatTimeMs(u.timestampMs))
            .join(", ")} largely reinforced and deepened the episode's core thesis with extra context.`;

  return {
    episodeId,
    podcastTitle,
    episodeTitle: title,
    thesis,
    perspectiveShift,
    verdict,
    verdictLabel,
    verdictExplanation,
    keyMoments: bookmarks.slice(0, 5).map((b) => ({
      timestampMs: b.timestampMs,
      label: b.attribute === "Unpack" ? `Unpack at ${formatTimeMs(b.timestampMs)}` : `Bookmark at ${formatTimeMs(b.timestampMs)}`,
      detail: b.question || b.segmentText || "Saved listening moment",
    })),
    generatedAt: new Date().toISOString(),
    model: "local-synthesis",
  };
}

export async function GET(request: NextRequest) {
  const email = await resolveRequestUserEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const episodeId = request.nextUrl.searchParams.get("episodeId")?.trim();
  if (!episodeId) {
    return NextResponse.json({ error: "`episodeId` query param is required." }, { status: 400 });
  }

  const [episode, playback, bookmarks, podcastHotspotData, savedSummary, listeningHistory] =
    await Promise.all([
      episodeStore.getById(episodeId),
      getUserPlaybackState(email),
      listUserBookmarks(email, episodeId),
      listPodcastHotspots(episodeId),
      getSavedListeningSummary(email, episodeId),
      getEpisodeListeningHistory(email, episodeId),
    ]);

  const progress = playback.progressByEpisode[episodeId];
  const unpacks = bookmarks.filter((b) => b.attribute === "Unpack");
  const furthestPositionMs = Math.max(
    listeningHistory.furthestPositionMs || 0,
    progress?.furthestPositionMs || 0,
    progress?.positionMs || 0
  );
  const listenedSec = Math.max(
    listeningHistory.totalListenedSec || 0,
    progress?.listenedSec || 0,
    Math.round((progress?.positionMs || 0) / 1000)
  );

  return NextResponse.json({
    episodeId,
    podcastTitle: episode?.podcastTitle || bookmarks[0]?.podcastTitle || "Podcast",
    episodeTitle: episode?.title || bookmarks[0]?.episodeTitle || "Episode",
    artworkUrl: episode?.artworkUrl || bookmarks[0]?.artworkUrl,
    firstListenedAt:
      listeningHistory.firstListenedAt ||
      progress?.firstListenedAt ||
      bookmarks[0]?.createdAt ||
      null,
    lastListenedAt:
      listeningHistory.lastListenedAt ||
      progress?.lastListenedAt ||
      progress?.updatedAt ||
      bookmarks[bookmarks.length - 1]?.createdAt ||
      null,
    completedAt: progress?.completedAt || null,
    furthestPositionMs,
    listenedSec,
    durationSec:
      episode?.durationSec ||
      (progress?.durationMs ? Math.round(progress.durationMs / 1000) : 0),
    dailyListening: listeningHistory.dailyListening,
    questionCount: unpacks.length,
    bookmarkCount: bookmarks.length,
    bookmarks,
    hotspots: podcastHotspotData.hotspots.slice(0, 5),
    summary: savedSummary,
  });
}

export async function POST(request: NextRequest) {
  const email = await resolveRequestUserEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  let body: { episodeId?: string; forceRefresh?: boolean };
  try {
    body = (await request.json()) as { episodeId?: string; forceRefresh?: boolean };
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const episodeId = body.episodeId?.trim();
  if (!episodeId) {
    return NextResponse.json({ error: "`episodeId` is required." }, { status: 400 });
  }

  if (!body.forceRefresh) {
    const cached = await getSavedListeningSummary(email, episodeId);
    if (cached) {
      return NextResponse.json({ summary: cached, cached: true });
    }
  }

  const [episode, bookmarks] = await Promise.all([
    episodeStore.getById(episodeId),
    listUserBookmarks(email, episodeId),
  ]);

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const fallback = buildFallbackSummary(episodeId, episode, bookmarks);
    await saveListeningSummary(email, episodeId, fallback);
    return NextResponse.json({ summary: fallback, cached: false });
  }

  const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const unpacks = bookmarks.filter((b) => b.attribute === "Unpack");
  const manualBookmarks = bookmarks.filter((b) => b.attribute !== "Unpack");

  const qaBlock =
    unpacks.length > 0
      ? unpacks
          .map(
            (u, i) =>
              `${i + 1}. [${formatTimeMs(u.timestampMs)}] (${u.timestampMs}ms)\n   Segment: ${u.segmentText || "(none)"}\n   Listener Question: ${u.question || ""}\n   Agent Response: ${u.response || ""}`
          )
          .join("\n\n")
      : "(The listener did not ask any Unpack questions during this episode.)";

  const bmBlock =
    manualBookmarks.length > 0
      ? manualBookmarks
          .map(
            (b, i) =>
              `${i + 1}. [${formatTimeMs(b.timestampMs)}] (${b.timestampMs}ms) ${b.segmentText || b.note || ""}`
          )
          .join("\n")
      : "(No manual bookmarks.)";

  const prompt = `You are Depthcasts' Post-Listening Synthesis Analyst.
Analyze the podcast episode below together with the listener's saved bookmarks and "Unpack" Q&A conversations.

Return ONLY valid JSON with this exact shape:
{
  "thesis": "2-3 crisp sentences explaining the core thesis/argument of the podcast episode.",
  "perspectiveShift": "2-4 sentences explaining what the listener discovered through their Q&A and bookmarks, and the perspective they shifted toward.",
  "verdict": "validated" | "poked_holes" | "nuanced",
  "verdictLabel": "Short headline (e.g. 'Poked Holes in the Thesis', 'Validated the Thesis', or 'Nuanced & Stress-Tested the Thesis')",
  "verdictExplanation": "2-4 sentences explicitly answering: Did the listener validate the thesis or poke holes in it, and exactly WHERE in the episode (cite specific claims and timestamps like 14:20)?",
  "keyMoments": [
    { "timestampMs": 123000, "label": "Short title", "detail": "1 sentence explaining why this moment mattered to the thesis or Q&A." }
  ]
}

=== PODCAST EPISODE ===
Podcast: ${episode?.podcastTitle || bookmarks[0]?.podcastTitle || "Podcast"}
Episode: ${episode?.title || bookmarks[0]?.episodeTitle || "Episode"}

=== TRANSCRIPT EXCERPT ===
${buildTranscriptSample(episode)}

=== LISTENER'S UNPACK Q&A LOG ===
${qaBlock}

=== LISTENER'S BOOKMARKS ===
${bmBlock}`;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const resp = await ai.models.generateContent({
      model: modelName,
      contents: prompt,
      config: {
        temperature: 0.4,
        responseMimeType: "application/json",
      },
    });

    const rawText = (resp.text || "").trim();
    const cleaned = rawText.replace(/^```(?:json)?\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned) as Partial<ListeningSummaryResult>;

    const verdict: ListeningSummaryResult["verdict"] =
      parsed.verdict === "validated" ||
      parsed.verdict === "poked_holes" ||
      parsed.verdict === "nuanced"
        ? parsed.verdict
        : "nuanced";

    const summary: ListeningSummaryResult = {
      episodeId,
      podcastTitle: episode?.podcastTitle || bookmarks[0]?.podcastTitle || "Podcast",
      episodeTitle: episode?.title || bookmarks[0]?.episodeTitle || "Episode",
      thesis: parsed.thesis?.trim() || buildFallbackSummary(episodeId, episode, bookmarks).thesis,
      perspectiveShift:
        parsed.perspectiveShift?.trim() ||
        buildFallbackSummary(episodeId, episode, bookmarks).perspectiveShift,
      verdict,
      verdictLabel:
        parsed.verdictLabel?.trim() ||
        (verdict === "poked_holes"
          ? "Poked Holes in the Thesis"
          : verdict === "validated"
            ? "Validated the Thesis"
            : "Nuanced the Thesis"),
      verdictExplanation:
        parsed.verdictExplanation?.trim() ||
        buildFallbackSummary(episodeId, episode, bookmarks).verdictExplanation,
      keyMoments: Array.isArray(parsed.keyMoments)
        ? parsed.keyMoments.slice(0, 6).map((m) => ({
            timestampMs: typeof m.timestampMs === "number" ? Math.max(0, Math.round(m.timestampMs)) : 0,
            label: String(m.label || "Key Moment"),
            detail: String(m.detail || ""),
          }))
        : [],
      generatedAt: new Date().toISOString(),
      model: modelName,
    };

    await saveListeningSummary(email, episodeId, summary);
    return NextResponse.json({ summary, cached: false });
  } catch (err) {
    console.warn("[listening-summary] Gemini synthesis failed, using fallback:", err);
    const fallback = buildFallbackSummary(episodeId, episode, bookmarks);
    await saveListeningSummary(email, episodeId, fallback);
    return NextResponse.json({ summary: fallback, cached: false });
  }
}

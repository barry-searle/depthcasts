import { EpisodeRecord, TranscriptSegment } from "./types";
import { formatTimeMs } from "./time";

export function extractLocalWindow(
  segments: TranscriptSegment[],
  currentTimestampMs: number,
  windowMs = 90_000
): TranscriptSegment[] {
  const windowStart = Math.max(0, currentTimestampMs - windowMs);
  const windowEnd = currentTimestampMs + 4_000;
  const matching = segments.filter(
    (s) => s.endMs >= windowStart && s.startMs <= windowEnd
  );
  if (matching.length > 0) return matching;
  // Fallback to closest preceding segment
  const before = segments.filter((s) => s.startMs <= currentTimestampMs);
  return before.slice(-3);
}

export function formatSegmentsForPrompt(segments: TranscriptSegment[]): string {
  return segments
    .map((s) => {
      const ts = formatTimeMs(s.startMs);
      const speaker = s.speaker ? `${s.speaker}: ` : "";
      return `[${ts}] ${speaker}${s.text}`;
    })
    .join("\n");
}

/**
 * Generates an analytical, context-grounded demo response when GEMINI_API_KEY
 * is not configured, so the full Pause & Argue streaming loop works out of the box.
 */
export function buildDemoSparringResponse(
  episode: EpisodeRecord,
  currentTimestampMs: number,
  userMessage: string
): string {
  const localSegments = extractLocalWindow(episode.segments, currentTimestampMs, 90_000);
  const active = localSegments[localSegments.length - 1] ?? episode.segments[0];
  const tsLabel = formatTimeMs(currentTimestampMs);
  const speaker = active?.speaker || "The speaker";
  const quote = active?.text || "this segment of the episode";
  const lower = userMessage.toLowerCase();

  if (lower.includes("steelman")) {
    return [
      `**Steelmanning ${speaker} at ${tsLabel}**`,
      "",
      `At **${tsLabel}**, ${speaker} argues: *"${quote}"*`,
      "",
      "To give this claim its strongest possible footing:",
      `1. **Structural incentives:** ${speaker} is pointing to a second-order constraint that critics often underestimate when looking only at short-term headlines.`,
      `2. **Empirical continuity:** Earlier in *${episode.title}*, the conversation established the baseline tension—this point extends that logic to its practical conclusion rather than relying on an edge case.`,
      "3. **The real test:** Even if the framing sounds bold, the core claim holds up if you evaluate it over a 3–5 year horizon rather than a single quarter.",
      "",
      "*Where would you push back first—on their underlying premise, or on the timeline they're assuming?*",
      "",
      "> _Local Demo Mode (add `GEMINI_API_KEY` in `.env.local` for live Gemini responses)._",
    ].join("\n");
  }

  if (lower.includes("summarize") || lower.includes("led up")) {
    const recapBullets = localSegments
      .slice(-4)
      .map(
        (seg) =>
          `- **[${formatTimeMs(seg.startMs)}] ${seg.speaker ?? "Speaker"}:** ${seg.text}`
      )
      .join("\n");

    return [
      `**What led up to ${tsLabel} in *${episode.title}***`,
      "",
      recapBullets || `- **[${tsLabel}]** ${quote}`,
      "",
      `**The core tension right now:** ${speaker} just pivoted the argument at **${tsLabel}**. Want me to stress-test their claim or compare it with the counterargument from earlier in the episode?`,
      "",
      "> _Local Demo Mode (add `GEMINI_API_KEY` in `.env.local` for live Gemini responses)._",
    ].join("\n");
  }

  if (lower.includes("challenge") || lower.includes("flaw") || lower.includes("counter")) {
    return [
      `**Challenging ${speaker}'s claim at ${tsLabel}**`,
      "",
      `Right before you paused, ${speaker} claimed: *"${quote}"*`,
      "",
      "Three sharp angles to push back on:",
      "1. **Hidden assumption:** They treat one variable as decisive while holding switching costs, distribution, or human behavior constant.",
      "2. **Selection bias:** The examples implied here tend to highlight best-case outliers while glossing over the messy median case.",
      `3. **Tension with the broader episode:** Earlier in *${episode.title}*, the other side raised a constraint that this point never fully refutes—it sidesteps it.`,
      "",
      "If you were in the studio right now, which of those three would you press them on?",
      "",
      "> _Local Demo Mode (add `GEMINI_API_KEY` in `.env.local` for live Gemini responses)._",
    ].join("\n");
  }

  return [
    `**Zeroing in on ${tsLabel} (*${episode.title}*)**`,
    "",
    `You asked: *"${userMessage}"*`,
    "",
    `Right at **${tsLabel}**, ${speaker} just said: *"${quote}"*`,
    "",
    "Here is the sharpest way to frame this debate:",
    `- **What's strong about their point:** ${speaker} is identifying a real mechanism that directly shapes outcomes in this domain.`,
    "- **What's contestable:** The claim slides quickly from an observation to a sweeping conclusion without proving the counter-case fails under different incentives.",
    "- **Connection to the episode:** Taken alongside the preceding 90 seconds of context, this is the exact hinge where the two sides actually disagree on priorities rather than just facts.",
    "",
    "Do you want to steelman the opposing side, or dissect the evidence behind this specific claim?",
    "",
    "> _Local Demo Mode (add `GEMINI_API_KEY` in `.env.local` for live Gemini responses)._",
  ].join("\n");
}

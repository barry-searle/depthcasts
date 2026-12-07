import { episodeStore } from "@/lib/store";
import { IntellicastApp } from "@/components/IntellicastApp";

export const dynamic = "force-dynamic";

export default async function SentimentPage() {
  const episodes = await episodeStore.listAll();
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());

  return (
    <IntellicastApp
      initialEpisodes={episodes}
      hasGeminiKey={hasGeminiKey}
      initialTab="sentiment"
    />
  );
}

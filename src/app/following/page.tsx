import { episodeStore } from "@/lib/store";
import { DepthcastsApp } from "@/components/DepthcastsApp";

export const dynamic = "force-dynamic";

export default async function FollowingPage() {
  const episodes = await episodeStore.listAll();
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());

  return (
    <DepthcastsApp
      initialEpisodes={episodes}
      hasGeminiKey={hasGeminiKey}
      initialTab="following"
    />
  );
}

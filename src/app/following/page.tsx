import { DepthcastsApp } from "@/components/DepthcastsApp";
import { getEpisodesForUser, resolveServerUserEmail } from "@/lib/user-library";

export const dynamic = "force-dynamic";

export default async function FollowingPage() {
  const email = await resolveServerUserEmail();
  const episodes = await getEpisodesForUser(email);
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());

  return (
    <DepthcastsApp
      initialEpisodes={episodes}
      hasGeminiKey={hasGeminiKey}
      initialTab="following"
    />
  );
}

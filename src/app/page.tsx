import { DepthcastsApp } from "@/components/DepthcastsApp";
import { getUserLandingState, resolveServerUserEmail } from "@/lib/user-library";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const email = await resolveServerUserEmail();
  const { episodes, isNewUser } = await getUserLandingState(email);
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());

  return (
    <DepthcastsApp
      initialEpisodes={episodes}
      hasGeminiKey={hasGeminiKey}
      initialTab={isNewUser ? "search" : "player"}
    />
  );
}

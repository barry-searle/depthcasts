import { cookies } from "next/headers";
import {
  ADMIN_SESSION_COOKIE,
  isGoogleOAuthConfigured,
  parseSignedSessionToken,
} from "@/lib/admin-auth";
import { getUserByEmail } from "@/lib/admin-store";
import { AdminConsole } from "@/components/AdminConsole";

export const dynamic = "force-dynamic";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; email?: string }>;
}) {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  const session = parseSignedSessionToken(token);
  const user = session ? await getUserByEmail(session.email) : null;
  const authorizedAdmin = user && user.level === "admin" ? user : null;

  const sp = await searchParams;
  let initialError: string | null = null;
  if (sp.error === "not_provisioned") {
    initialError = `Account ${sp.email || ""} is not provisioned in the Firestore users table.`;
  } else if (sp.error === "not_admin") {
    initialError = `Account ${sp.email || ""} does not have level="admin" access.`;
  } else if (sp.error === "oauth_not_configured") {
    initialError = "Google OAuth environment variables are not configured yet.";
  } else if (sp.error) {
    initialError = sp.error;
  }

  return (
    <AdminConsole
      initialUser={authorizedAdmin}
      googleOAuthConfigured={isGoogleOAuthConfigured()}
      initialError={initialError}
    />
  );
}

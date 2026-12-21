import { NextRequest, NextResponse } from "next/server";
import { OAuth2Client } from "google-auth-library";
import { createSignedSessionToken, isGoogleOAuthConfigured } from "@/lib/admin-auth";
import { getUserByEmail, normalizeEmail } from "@/lib/admin-store";

/**
 * Native mobile sign-in endpoint for Android Credential Manager.
 * Verifies the Google ID token against GOOGLE_OAUTH_CLIENT_ID, checks Firestore
 * `users` RBAC allowlist, and returns a signed 30-day Bearer session token.
 */
const MOBILE_SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days
export async function POST(request: NextRequest) {
  if (!isGoogleOAuthConfigured()) {
    return NextResponse.json(
      { error: "Google OAuth is not configured on this server." },
      { status: 503 }
    );
  }

  let body: { idToken?: string };
  try {
    body = (await request.json()) as { idToken?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const idToken = body.idToken?.trim();
  if (!idToken) {
    return NextResponse.json({ error: "`idToken` is required." }, { status: 400 });
  }

  try {
    const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() || "";
    const oauthClient = new OAuth2Client(clientId);
    const ticket = await oauthClient.verifyIdToken({
      idToken,
      audience: clientId,
    });
    const payload = ticket.getPayload();
    if (!payload?.email || !payload.email_verified) {
      return NextResponse.json(
        { error: "Google account email is missing or unverified." },
        { status: 401 }
      );
    }

    const email = normalizeEmail(payload.email);
    const user = await getUserByEmail(email);
    if (!user) {
      return NextResponse.json(
        { error: `${email} is not provisioned in Depthcasts.` },
        { status: 403 }
      );
    }

    const token = createSignedSessionToken(
      user.email,
      payload.name || user.name,
      user.level,
      MOBILE_SESSION_TTL_SEC
    );
    return NextResponse.json({
      token,
      user: {
        email: user.email,
        name: payload.name || user.name,
        level: user.level,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to verify Google ID token.";
    return NextResponse.json({ error: msg }, { status: 401 });
  }
}

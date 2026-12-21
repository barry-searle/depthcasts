import crypto from "crypto";
import { NextRequest } from "next/server";
import { OAuth2Client } from "google-auth-library";
import { AdminUser, UserLevel, getUserByEmail, normalizeEmail } from "./admin-store";

export const ADMIN_SESSION_COOKIE = "intellicast_admin_session";
const SESSION_TTL_SEC = 60 * 60 * 24 * 7; // 7 days

export function getSessionSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET?.trim() ||
    crypto
      .createHash("sha256")
      .update(`intellicast-admin::${process.env.GEMINI_API_KEY || "local-dev-secret"}`)
      .digest("hex")
  );
}

export interface SessionPayload {
  email: string;
  name?: string;
  level?: UserLevel;
  exp: number;
}

export function createSignedSessionToken(
  email: string,
  name?: string,
  level: UserLevel = "user",
  ttlSec: number = SESSION_TTL_SEC
): string {
  const payload: SessionPayload = {
    email: normalizeEmail(email),
    ...(name ? { name } : {}),
    level,
    exp: Math.floor(Date.now() / 1000) + ttlSec,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function parseSignedSessionToken(token?: string): SessionPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");

  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
      return null;
    }
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf-8")
    ) as SessionPayload;
    if (!payload.email || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() &&
      process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim()
  );
}

/**
 * Resolves the external public origin accurately behind Cloud Run's reverse proxy.
 */
export function getRequestOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host") || request.nextUrl.host;
  const isLocal = host.startsWith("localhost") || host.startsWith("127.0.0.1");
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto = forwardedProto || (isLocal ? "http" : "https");
  return `${proto}://${host}`;
}

export function getGoogleOAuthRedirectUri(origin: string): string {
  return (
    process.env.GOOGLE_OAUTH_REDIRECT_URI?.trim() ||
    `${origin}/api/admin/auth/callback`
  );
}

export function buildGoogleOAuthLoginUrl(origin: string, state: string): string {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() || "";
  const redirectUri = getGoogleOAuthRedirectUri(origin);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    access_type: "online",
    prompt: "select_account",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleAuthCode(
  code: string,
  origin: string
): Promise<{ email: string; name?: string }> {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() || "";
  const redirectUri = getGoogleOAuthRedirectUri(origin);

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    const text = await tokenRes.text().catch(() => "");
    throw new Error(`Google OAuth token exchange failed: ${text.slice(0, 200)}`);
  }

  const tokenData = (await tokenRes.json()) as { id_token?: string };
  if (!tokenData.id_token) {
    throw new Error("Google OAuth did not return an id_token.");
  }

  const oauthClient = new OAuth2Client(clientId);
  const ticket = await oauthClient.verifyIdToken({
    idToken: tokenData.id_token,
    audience: clientId,
  });
  const payload = ticket.getPayload();
  if (!payload?.email || !payload.email_verified) {
    throw new Error("Google account email is missing or unverified.");
  }

  return {
    email: normalizeEmail(payload.email),
    name: payload.name,
  };
}

export function extractSessionToken(request: NextRequest): string | undefined {
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  return request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
}

/**
 * Verifies the incoming request has a valid signed session cookie or Bearer token
 * AND that the user exists in the Firestore `users` table (either "admin" or "user").
 */
export async function requireUser(request: NextRequest): Promise<AdminUser | null> {
  const token = extractSessionToken(request);
  const session = parseSignedSessionToken(token);
  if (!session) return null;

  const user = await getUserByEmail(session.email);
  if (!user) return null;
  return user;
}

/**
 * Verifies the incoming request has a valid signed session cookie AND that the
 * user is authorized with `level === "admin"` in the Firestore `users` table.
 */
export async function requireAdmin(request: NextRequest): Promise<AdminUser | null> {
  const user = await requireUser(request);
  if (!user || user.level !== "admin") {
    return null;
  }
  return user;
}

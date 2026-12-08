import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  buildGoogleOAuthLoginUrl,
  getRequestOrigin,
  isGoogleOAuthConfigured,
} from "@/lib/admin-auth";

function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return "/";
  }
  return raw;
}

export async function GET(request: NextRequest) {
  const origin = getRequestOrigin(request);
  const nextPath = sanitizeNextPath(request.nextUrl.searchParams.get("next"));

  if (!isGoogleOAuthConfigured()) {
    const dest = nextPath.startsWith("/admin") ? "/admin" : "/login";
    return NextResponse.redirect(
      new URL(`${dest}?error=oauth_not_configured`, origin)
    );
  }

  const state = crypto.randomBytes(16).toString("hex");
  const authUrl = buildGoogleOAuthLoginUrl(origin, state);
  const isHttps = origin.startsWith("https://");
  const res = NextResponse.redirect(authUrl);
  res.cookies.set("intellicast_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    maxAge: 600,
    path: "/",
  });
  res.cookies.set("intellicast_oauth_next", nextPath, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    maxAge: 600,
    path: "/",
  });
  return res;
}

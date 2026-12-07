import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  buildGoogleOAuthLoginUrl,
  isGoogleOAuthConfigured,
} from "@/lib/admin-auth";

export async function GET(request: NextRequest) {
  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(
      new URL("/admin?error=oauth_not_configured", request.nextUrl.origin)
    );
  }

  const state = crypto.randomBytes(16).toString("hex");
  const authUrl = buildGoogleOAuthLoginUrl(request.nextUrl.origin, state);
  const res = NextResponse.redirect(authUrl);
  res.cookies.set("intellicast_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    maxAge: 600,
    path: "/",
  });
  return res;
}

import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  createSignedSessionToken,
  exchangeGoogleAuthCode,
  getRequestOrigin,
} from "@/lib/admin-auth";
import { getUserByEmail } from "@/lib/admin-store";

function sanitizeNextPath(raw?: string): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return "/";
  }
  return raw;
}

export async function GET(request: NextRequest) {
  const origin = getRequestOrigin(request);
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const expectedState = request.cookies.get("intellicast_oauth_state")?.value;
  const nextPath = sanitizeNextPath(request.cookies.get("intellicast_oauth_next")?.value);

  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(new URL("/login?error=invalid_oauth_state", origin));
  }

  try {
    const identity = await exchangeGoogleAuthCode(code, origin);
    const user = await getUserByEmail(identity.email);

    if (!user) {
      return NextResponse.redirect(
        new URL(
          `/login?error=not_provisioned&email=${encodeURIComponent(identity.email)}`,
          origin
        )
      );
    }

    const token = createSignedSessionToken(
      user.email,
      identity.name || user.name,
      user.level
    );

    const isHttps = origin.startsWith("https://");
    let redirectTarget = nextPath;
    if (nextPath.startsWith("/admin") && user.level !== "admin") {
      redirectTarget = "/?error=not_admin";
    }

    const res = NextResponse.redirect(new URL(redirectTarget, origin));
    res.cookies.set(ADMIN_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      maxAge: 60 * 60 * 24 * 7,
      path: "/",
    });
    res.cookies.delete("intellicast_oauth_state");
    res.cookies.delete("intellicast_oauth_next");
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "OAuth sign-in failed";
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(msg)}`, origin)
    );
  }
}

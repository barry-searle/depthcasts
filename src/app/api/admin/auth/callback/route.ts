import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  createSignedSessionToken,
  exchangeGoogleAuthCode,
} from "@/lib/admin-auth";
import { getUserByEmail } from "@/lib/admin-store";

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const expectedState = request.cookies.get("intellicast_oauth_state")?.value;

  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(new URL("/admin?error=invalid_oauth_state", origin));
  }

  try {
    const identity = await exchangeGoogleAuthCode(code, origin);
    const user = await getUserByEmail(identity.email);

    if (!user) {
      return NextResponse.redirect(
        new URL(`/admin?error=not_provisioned&email=${encodeURIComponent(identity.email)}`, origin)
      );
    }

    if (user.level !== "admin") {
      return NextResponse.redirect(
        new URL(`/admin?error=not_admin&email=${encodeURIComponent(identity.email)}`, origin)
      );
    }

    const token = createSignedSessionToken(user.email, identity.name || user.name);
    const res = NextResponse.redirect(new URL("/admin", origin));
    res.cookies.set(ADMIN_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
      maxAge: 60 * 60 * 24 * 7,
      path: "/",
    });
    res.cookies.delete("intellicast_oauth_state");
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "OAuth sign-in failed";
    return NextResponse.redirect(
      new URL(`/admin?error=${encodeURIComponent(msg)}`, origin)
    );
  }
}

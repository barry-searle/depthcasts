import { execFile } from "child_process";
import { promisify } from "util";
import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  createSignedSessionToken,
  isGoogleOAuthConfigured,
} from "@/lib/admin-auth";
import { getUserByEmail, normalizeEmail } from "@/lib/admin-store";

const execFileAsync = promisify(execFile);

/**
 * Localhost-only fallback when GOOGLE_OAUTH_CLIENT_ID is not yet configured:
 * verifies the active authenticated local `gcloud` Google account against the
 * Firestore `users` table (must have level === "admin").
 */
export async function POST(request: NextRequest) {
  const host = request.headers.get("host") || "";
  const isLocalhost = host.startsWith("localhost") || host.startsWith("127.0.0.1");
  if (!isLocalhost || isGoogleOAuthConfigured()) {
    return NextResponse.json(
      { error: "Use Google OAuth sign-in." },
      { status: 403 }
    );
  }

  try {
    const { stdout } = await execFileAsync(
      "gcloud",
      ["config", "get-value", "account"],
      {
        timeout: 8000,
        env: {
          ...process.env,
          CLOUDSDK_METRICS_ENVIRONMENT: `${
            process.env.CLOUDSDK_METRICS_ENVIRONMENT
              ? `${process.env.CLOUDSDK_METRICS_ENVIRONMENT} `
              : ""
          }datacloud.antigravity`,
        },
      }
    );

    const email = normalizeEmail(stdout);
    if (!email || !email.includes("@")) {
      return NextResponse.json(
        { error: "No active gcloud Google account found." },
        { status: 401 }
      );
    }

    const user = await getUserByEmail(email);
    if (!user || user.level !== "admin") {
      return NextResponse.json(
        {
          error: `Account ${email} is not authorized as an admin in the Firestore users table.`,
        },
        { status: 403 }
      );
    }

    const token = createSignedSessionToken(user.email, user.name, user.level);
    const res = NextResponse.json({ user });
    res.cookies.set(ADMIN_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      maxAge: 60 * 60 * 24 * 7,
      path: "/",
    });
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to verify local gcloud identity.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

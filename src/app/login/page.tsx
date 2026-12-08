import React from "react";
import Link from "next/link";
import { ShieldAlert, Lock } from "lucide-react";

interface LoginPageProps {
  searchParams: Promise<{
    next?: string;
    error?: string;
    email?: string;
  }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const nextPath =
    params.next && params.next.startsWith("/") && !params.next.startsWith("//")
      ? params.next
      : "/";
  const error = params.error;
  const email = params.email;

  let errorMessage: string | null = null;
  if (error === "not_provisioned") {
    errorMessage = email
      ? `${email} is not on the Depthcasts allowlist yet. Ask an admin to grant access.`
      : "Your Google account is not on the Depthcasts allowlist yet.";
  } else if (error === "not_admin") {
    errorMessage = "Your account has listener access only and cannot open the Admin Console.";
  } else if (error === "oauth_not_configured") {
    errorMessage =
      "Google OAuth credentials (GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET) are not configured on this server yet.";
  } else if (error === "invalid_oauth_state") {
    errorMessage = "Your sign-in session expired. Please try signing in again.";
  } else if (error) {
    errorMessage = error;
  }

  const loginHref = `/api/admin/auth/login?next=${encodeURIComponent(nextPath)}`;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#090b10] px-5 py-10 text-slate-100">
      <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-white/[0.04] p-7 shadow-2xl backdrop-blur-xl">
        <div className="flex flex-col items-center text-center">
          <img
            src="/icons/icon-192.png"
            alt="Depthcasts"
            className="h-16 w-16 rounded-2xl border border-white/15 shadow-lg"
          />
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">
            Depthcasts
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Sign in with your approved Google account to listen and unpack episodes.
          </p>
        </div>

        {errorMessage && (
          <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs leading-relaxed text-rose-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        <a
          href={loginHref}
          className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-indigo-500 via-violet-500 to-sky-500 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110 active:scale-[0.99]"
        >
          <Lock className="h-4 w-4" />
          <span>Continue with Google</span>
        </a>

        <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-500">
          Private access protected by Google OAuth &amp; Firestore RBAC.
          {nextPath.startsWith("/admin") && (
            <>
              {" "}
              <Link href="/" className="text-indigo-400 underline hover:text-indigo-300">
                Back to Player
              </Link>
            </>
          )}
        </p>
      </div>
    </main>
  );
}

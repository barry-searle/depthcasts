import { NextRequest, NextResponse } from "next/server";

const SESSION_COOKIE = "intellicast_admin_session";

interface EdgeSessionPayload {
  email?: string;
  name?: string;
  level?: "admin" | "user";
  exp?: number;
}

function isPublicPath(pathname: string): boolean {
  if (
    pathname === "/login" ||
    pathname === "/manifest.json" ||
    pathname === "/sw.js" ||
    pathname === "/favicon.ico"
  ) {
    return true;
  }
  if (
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/icons/") ||
    pathname.startsWith("/audio/") ||
    pathname.startsWith("/api/admin/auth/")
  ) {
    return true;
  }
  return false;
}

function shouldEnforceAuth(): boolean {
  if (process.env.REQUIRE_AUTH === "true") return true;
  if (process.env.K_SERVICE) return true; // Always enforce on Google Cloud Run
  return Boolean(
    process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() &&
      process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim()
  );
}

function base64UrlToUint8Array(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function deriveSessionSecret(): Promise<string> {
  const explicit = process.env.ADMIN_SESSION_SECRET?.trim();
  if (explicit) return explicit;

  const raw = new TextEncoder().encode(
    `intellicast-admin::${process.env.GEMINI_API_KEY || "local-dev-secret"}`
  );
  const digest = await crypto.subtle.digest("SHA-256", raw);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function verifySessionTokenEdge(token?: string): Promise<EdgeSessionPayload | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;

  try {
    const secret = await deriveSessionSecret();
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded));
    const expectedSig = uint8ArrayToBase64Url(new Uint8Array(mac));

    if (sig.length !== expectedSig.length) return null;
    let diff = 0;
    for (let i = 0; i < sig.length; i++) {
      diff |= sig.charCodeAt(i) ^ expectedSig.charCodeAt(i);
    }
    if (diff !== 0) return null;

    const json = new TextDecoder().decode(base64UrlToUint8Array(encoded));
    const payload = JSON.parse(json) as EdgeSessionPayload;
    if (!payload.email || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function getExternalOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host") || request.nextUrl.host;
  const isLocal = host.startsWith("localhost") || host.startsWith("127.0.0.1");
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto = forwardedProto || (isLocal ? "http" : "https");
  return `${proto}://${host}`;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  if (!shouldEnforceAuth()) {
    return NextResponse.next();
  }

  const authHeader = request.headers.get("authorization");
  const bearerToken =
    authHeader && authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : undefined;
  const token = bearerToken || request.cookies.get(SESSION_COOKIE)?.value;
  const session = await verifySessionTokenEdge(token);

  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Authentication required. Please sign in with Google." },
        { status: 401 }
      );
    }
    const origin = getExternalOrigin(request);
    const loginUrl = new URL("/login", origin);
    if (pathname && pathname !== "/") {
      loginUrl.searchParams.set("next", pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  // Enforce admin-only access on /admin and /api/admin/*
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const isAdminApi = pathname.startsWith("/api/admin/");
  if ((isAdminRoute || isAdminApi) && session.level !== "admin") {
    if (isAdminApi) {
      return NextResponse.json(
        { error: "Forbidden: Admin role required." },
        { status: 403 }
      );
    }
    const origin = getExternalOrigin(request);
    return NextResponse.redirect(new URL("/?error=not_admin", origin));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};

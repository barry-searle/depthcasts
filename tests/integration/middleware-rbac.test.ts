import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
import { ADMIN_SESSION_COOKIE, createSignedSessionToken } from "@/lib/admin-auth";

describe("Edge middleware OAuth & RBAC enforcement", () => {
  const originalKService = process.env.K_SERVICE;
  const originalRequireAuth = process.env.REQUIRE_AUTH;

  beforeEach(() => {
    process.env.K_SERVICE = "depthcasts";
    process.env.REQUIRE_AUTH = "true";
  });

  afterEach(() => {
    if (originalKService === undefined) delete process.env.K_SERVICE;
    else process.env.K_SERVICE = originalKService;
    if (originalRequireAuth === undefined) delete process.env.REQUIRE_AUTH;
    else process.env.REQUIRE_AUTH = originalRequireAuth;
  });

  it("allows public PWA assets and auth routes without sign-in", async () => {
    for (const path of [
      "/manifest.json",
      "/sw.js",
      "/icons/icon-192.png",
      "/login",
      "/api/admin/auth/mobile",
    ]) {
      const req = new NextRequest(`https://depthcasts.com${path}`);
      const res = await middleware(req);
      expect(res.status, `Expected 200 pass-through for ${path}`).toBe(200);
    }
  });

  it("redirects unauthenticated web requests to /login and returns 401 on APIs", async () => {
    const rootRes = await middleware(new NextRequest("https://depthcasts.com/"));
    expect(rootRes.status).toBe(307);
    expect(rootRes.headers.get("location")).toBe("https://depthcasts.com/login");

    const adminRes = await middleware(new NextRequest("https://depthcasts.com/admin"));
    expect(adminRes.status).toBe(307);
    expect(adminRes.headers.get("location")).toBe("https://depthcasts.com/login?next=%2Fadmin");

    const apiRes = await middleware(new NextRequest("https://depthcasts.com/api/episodes"));
    expect(apiRes.status).toBe(401);
  });

  it("allows listener user on main app & APIs but blocks /admin and /api/admin/*", async () => {
    const userToken = createSignedSessionToken("gabriela.searle@gmail.com", "Gabriela", "user");

    const appRes = await middleware(
      new NextRequest("https://depthcasts.com/", {
        headers: { Cookie: `${ADMIN_SESSION_COOKIE}=${userToken}` },
      })
    );
    expect(appRes.status).toBe(200);

    const mobileApiRes = await middleware(
      new NextRequest("https://depthcasts.com/api/unpack", {
        headers: { Authorization: `Bearer ${userToken}` },
      })
    );
    expect(mobileApiRes.status).toBe(200);

    const adminPageRes = await middleware(
      new NextRequest("https://depthcasts.com/admin", {
        headers: { Cookie: `${ADMIN_SESSION_COOKIE}=${userToken}` },
      })
    );
    expect(adminPageRes.status).toBe(307);
    expect(adminPageRes.headers.get("location")).toBe("https://depthcasts.com/?error=not_admin");

    const adminApiRes = await middleware(
      new NextRequest("https://depthcasts.com/api/admin/whisper-pool", {
        headers: { Authorization: `Bearer ${userToken}` },
      })
    );
    expect(adminApiRes.status).toBe(403);
  });

  it("allows admin user on both main app and /admin", async () => {
    const adminToken = createSignedSessionToken("barry.searle@gmail.com", "Barry", "admin");

    const adminPageRes = await middleware(
      new NextRequest("https://depthcasts.com/admin", {
        headers: { Cookie: `${ADMIN_SESSION_COOKIE}=${adminToken}` },
      })
    );
    expect(adminPageRes.status).toBe(200);

    const adminApiRes = await middleware(
      new NextRequest("https://depthcasts.com/api/admin/whisper-pool", {
        headers: { Cookie: `${ADMIN_SESSION_COOKIE}=${adminToken}` },
      })
    );
    expect(adminApiRes.status).toBe(200);
  });
});

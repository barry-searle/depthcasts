import { NextRequest, NextResponse } from "next/server";
import { isGoogleOAuthConfigured, requireAdmin } from "@/lib/admin-auth";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  return NextResponse.json({
    authenticated: Boolean(admin),
    user: admin,
    googleOAuthConfigured: isGoogleOAuthConfigured(),
  });
}

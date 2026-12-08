import { NextRequest, NextResponse } from "next/server";
import { isGoogleOAuthConfigured, requireAdmin, requireUser } from "@/lib/admin-auth";

export async function GET(request: NextRequest) {
  const user = await requireUser(request);
  const admin = await requireAdmin(request);
  return NextResponse.json({
    authenticated: Boolean(admin),
    signedIn: Boolean(user),
    user: admin,
    currentUser: user,
    googleOAuthConfigured: isGoogleOAuthConfigured(),
  });
}

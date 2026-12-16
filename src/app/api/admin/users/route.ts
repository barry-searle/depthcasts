import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import {
  UserLevel,
  deleteUser,
  listUsers,
  normalizeEmail,
  upsertUser,
} from "@/lib/admin-store";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  const users = await listUsers();
  return NextResponse.json({ users });
}

export async function POST(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      email?: string;
      name?: string;
      level?: UserLevel;
    };

    const email = normalizeEmail(body.email || "");
    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Please enter a valid Google email address." }, { status: 400 });
    }

    const level: UserLevel = body.level === "admin" ? "admin" : "user";
    const user = await upsertUser({
      email,
      name: body.name,
      level,
      addedBy: admin.email,
    });

    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to provision user.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      email?: string;
      level?: UserLevel;
      name?: string;
    };

    const email = normalizeEmail(body.email || "");
    if (!email) {
      return NextResponse.json({ error: "`email` is required." }, { status: 400 });
    }
    if (email === admin.email && body.level !== "admin") {
      return NextResponse.json(
        { error: "You cannot demote your own admin account." },
        { status: 400 }
      );
    }

    const level: UserLevel = body.level === "admin" ? "admin" : "user";
    const user = await upsertUser({
      email,
      name: body.name,
      level,
      addedBy: admin.email,
    });

    return NextResponse.json({ user });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update user.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  const email = normalizeEmail(request.nextUrl.searchParams.get("email") || "");
  if (!email) {
    return NextResponse.json({ error: "`email` query param is required." }, { status: 400 });
  }
  if (email === admin.email) {
    return NextResponse.json(
      { error: "You cannot delete your own active admin account." },
      { status: 400 }
    );
  }

  try {
    const report = await deleteUser(email);
    return NextResponse.json({ deleted: email, report });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to delete user.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

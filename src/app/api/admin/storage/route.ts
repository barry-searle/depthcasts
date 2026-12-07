import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import {
  listFirestoreEpisodes,
  listGcsTranscripts,
  readGcsTranscript,
} from "@/lib/admin-store";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  try {
    const objectPath = request.nextUrl.searchParams.get("objectPath")?.trim();
    if (objectPath) {
      const content = await readGcsTranscript(objectPath);
      return NextResponse.json({ objectPath, content });
    }

    const [firestoreEpisodes, gcsTranscripts] = await Promise.all([
      listFirestoreEpisodes(),
      listGcsTranscripts(),
    ]);

    return NextResponse.json({
      firestoreEpisodes,
      gcsTranscripts,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load storage inventory.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

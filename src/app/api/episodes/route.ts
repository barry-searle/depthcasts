import { NextRequest, NextResponse } from "next/server";
import { episodeStore } from "@/lib/store";

export async function GET() {
  const episodes = await episodeStore.listAll();
  return NextResponse.json({
    episodes,
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
}

export async function DELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ error: "`id` query param is required." }, { status: 400 });
  }
  await episodeStore.delete(id);
  return NextResponse.json({ deleted: id });
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { searchVideos } from "@/lib/queries";

const querySchema = z.object({
  q: z.string().trim().min(1).max(120),
});

export async function GET(request: Request) {
  const parsed = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a search term." }, { status: 400 });
  }

  const results = await searchVideos(parsed.data.q);
  return NextResponse.json({ results });
}

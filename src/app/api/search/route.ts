import { NextResponse } from "next/server";
import { z } from "zod";
import {
  searchChannels,
  searchPlaylists,
  searchVideos,
} from "@/lib/queries";

const querySchema = z.object({
  q: z.string().trim().min(1).max(120),
  sort: z.enum(["relevance", "newest", "views"]).optional(),
  duration: z.enum(["short", "medium", "long"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export async function GET(request: Request) {
  const parsed = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a search term." }, { status: 400 });
  }

  const [results, channels, playlists] = await Promise.all([
    searchVideos(parsed.data.q, {
      sort: parsed.data.sort,
      duration: parsed.data.duration,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
    }),
    searchChannels(parsed.data.q, 6),
    searchPlaylists(parsed.data.q, 6),
  ]);

  return NextResponse.json({ results, channels, playlists });
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { RATE_LIMITS, rateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { getOrCreateChannel } from "@/lib/channels";
import { db } from "@/lib/db";
import { playlists } from "@/lib/db/schema/app-schema";
import { listChannelPlaylists } from "@/lib/queries";

const createSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).optional().default(""),
  visibility: z.enum(["private", "unlisted", "public"]).optional().default("public"),
});

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to see your playlists." },
      { status: 401 },
    );
  }

  const channel = await getOrCreateChannel(session.user.id, session.user.name);
  const videoId = new URL(request.url).searchParams.get("videoId") ?? undefined;
  const rows = await listChannelPlaylists(channel.id, videoId);

  return NextResponse.json({ playlists: rows });
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to create a playlist." },
      { status: 401 },
    );
  }

  const limit = rateLimit(`playlist:${session.user.id}`, RATE_LIMITS.playlist);
  if (!limit.ok) {
    return rateLimitResponse(limit, "Too many playlists created. Try again later.");
  }

  const parsed = createSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid playlist." },
      { status: 400 },
    );
  }

  const channel = await getOrCreateChannel(session.user.id, session.user.name);

  const [created] = await db
    .insert(playlists)
    .values({
      channelId: channel.id,
      title: parsed.data.title,
      description: parsed.data.description,
      visibility: parsed.data.visibility,
    })
    .returning();

  return NextResponse.json({ playlist: created }, { status: 201 });
}

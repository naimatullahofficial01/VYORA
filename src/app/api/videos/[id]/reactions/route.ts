import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { RATE_LIMITS, rateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { db } from "@/lib/db";
import { videos, videoReactions } from "@/lib/db/schema/app-schema";

const reactionSchema = z.object({
  kind: z.enum(["like", "dislike"]),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to react to videos." },
      { status: 401 },
    );
  }

  const limit = rateLimit(`reaction:${session.user.id}`, RATE_LIMITS.reaction);
  if (!limit.ok) {
    return rateLimitResponse(limit, "Too many reactions. Slow down and try again.");
  }

  const { id: videoId } = await params;

  const parsed = reactionSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid reaction." },
      { status: 400 },
    );
  }

  const video = await db.query.videos.findFirst({
    where: eq(videos.id, videoId),
    with: { channel: true },
  });
  if (!video) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }
  if (video.visibility !== "public" && video.channel.userId !== session.user.id) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  const existing = await db.query.videoReactions.findFirst({
    where: and(
      eq(videoReactions.videoId, videoId),
      eq(videoReactions.userId, session.user.id),
    ),
  });

  if (existing?.kind === parsed.data.kind) {
    await db.delete(videoReactions).where(eq(videoReactions.id, existing.id));
    return NextResponse.json({ reaction: null });
  }

  if (existing) {
    await db
      .update(videoReactions)
      .set({ kind: parsed.data.kind, createdAt: new Date() })
      .where(eq(videoReactions.id, existing.id));
  } else {
    await db
      .insert(videoReactions)
      .values({
        videoId,
        userId: session.user.id,
        kind: parsed.data.kind,
      });
  }

  return NextResponse.json({ reaction: parsed.data.kind });
}

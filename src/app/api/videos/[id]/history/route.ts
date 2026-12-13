import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { RATE_LIMITS, rateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { db } from "@/lib/db";
import { videos, watchHistory } from "@/lib/db/schema/app-schema";

const progressSchema = z.object({
  positionSeconds: z.number().int().nonnegative(),
  completed: z.boolean().optional().default(false),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to save your watch progress." },
      { status: 401 },
    );
  }

  const limit = rateLimit(`history:${session.user.id}`, RATE_LIMITS.history);
  if (!limit.ok) {
    return rateLimitResponse(limit, "Too many progress updates. Try again shortly.");
  }

  const { id: videoId } = await params;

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

  const parsed = progressSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid progress." },
      { status: 400 },
    );
  }

  await db
    .insert(watchHistory)
    .values({
      userId: session.user.id,
      videoId,
      positionSeconds: parsed.data.positionSeconds,
      completed: parsed.data.completed,
      watchedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [watchHistory.userId, watchHistory.videoId],
      set: {
        positionSeconds: parsed.data.positionSeconds,
        completed: parsed.data.completed,
        watchedAt: new Date(),
      },
    });

  return NextResponse.json({ ok: true });
}

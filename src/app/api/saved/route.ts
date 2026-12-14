import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { RATE_LIMITS, rateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { db } from "@/lib/db";
import { savedVideos, videos } from "@/lib/db/schema/app-schema";
import { listSavedVideos, nextSavedPosition, reorderSavedVideo } from "@/lib/queries";

const toggleSchema = z.object({
  videoId: z.string().trim().min(1),
  save: z.boolean().optional(),
  direction: z.enum(["up", "down"]).optional(),
});

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to see your saved videos." },
      { status: 401 },
    );
  }

  const rows = await listSavedVideos(session.user.id);
  return NextResponse.json({ videos: rows });
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to save videos to Watch later." },
      { status: 401 },
    );
  }

  const limit = rateLimit(`saved:${session.user.id}`, RATE_LIMITS.saved);
  if (!limit.ok) {
    return rateLimitResponse(limit, "Too many saves. Try again shortly.");
  }

  const parsed = toggleSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request." },
      { status: 400 },
    );
  }

  const { videoId } = parsed.data;

  if (parsed.data.direction) {
    const result = await reorderSavedVideo(
      session.user.id,
      videoId,
      parsed.data.direction,
    );
    if (!result.moved && result.reason === "missing") {
      return NextResponse.json({ error: "Video is not saved." }, { status: 404 });
    }
    const rows = await listSavedVideos(session.user.id);
    return NextResponse.json({ videos: rows, moved: result.moved });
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

  const existing = await db.query.savedVideos.findFirst({
    where: and(
      eq(savedVideos.userId, session.user.id),
      eq(savedVideos.videoId, videoId),
    ),
  });

  const shouldSave = parsed.data.save ?? !existing;

  if (shouldSave && !existing) {
    await db.insert(savedVideos).values({
      userId: session.user.id,
      videoId,
      position: await nextSavedPosition(session.user.id),
    });
  } else if (!shouldSave && existing) {
    await db
      .delete(savedVideos)
      .where(
        and(
          eq(savedVideos.userId, session.user.id),
          eq(savedVideos.videoId, videoId),
        ),
      );
  }

  return NextResponse.json({ saved: shouldSave });
}

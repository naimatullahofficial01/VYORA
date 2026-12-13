import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { videos } from "@/lib/db/schema/app-schema";
import { getVideoProvider } from "@/lib/video";

type StreamWebhookBody = {
  uid?: string;
  status?: string;
  duration?: number;
  thumbnail?: string;
};

export async function POST(request: Request) {
  const body = (await request.json()) as StreamWebhookBody;
  if (!body.uid) {
    return NextResponse.json({ error: "Missing video uid." }, { status: 400 });
  }

  const video = await db.query.videos.findFirst({
    where: eq(videos.sourceUid, body.uid),
  });
  if (!video) {
    return NextResponse.json({ ok: true });
  }

  if (body.status === "error") {
    await db
      .update(videos)
      .set({
        status: "failed",
        errorMessage: "The provider could not process this video.",
        updatedAt: new Date(),
      })
      .where(eq(videos.id, video.id));
    return NextResponse.json({ ok: true });
  }

  if (body.status === "ready" || body.status === "complete") {
    const asset = await getVideoProvider().resolveAsset({
      videoId: video.id,
      providerUid: body.uid,
    });

    await db
      .update(videos)
      .set({
        status: "ready",
        playbackUrl: asset.playbackUrl ?? video.playbackUrl,
        thumbnailUrl: asset.thumbnailUrl ?? body.thumbnail ?? video.thumbnailUrl,
        durationSeconds: asset.durationSeconds ?? body.duration ?? null,
        publishedAt: video.visibility === "public" ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(videos.id, video.id));
  }

  return NextResponse.json({ ok: true });
}

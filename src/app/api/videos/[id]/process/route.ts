import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import path from "node:path";
import { existsSync } from "node:fs";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { videoAssets, videos } from "@/lib/db/schema/app-schema";
import { videoDir } from "@/lib/video/storage";
import {
  extractThumbnail,
  extractWaveform,
  transcodeToHls,
} from "@/lib/video/transcode";
import { generateThumbnailVariants } from "@/lib/video/thumbnails";

export const maxDuration = 300;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to process videos." }, { status: 401 });
  }

  const { id } = await params;
  const video = await db.query.videos.findFirst({
    where: eq(videos.id, id),
    with: { channel: true },
  });
  if (!video || video.channel.userId !== session.user.id) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }
  if (video.provider !== "local") {
    return NextResponse.json({ error: "Unsupported provider." }, { status: 400 });
  }
  if (video.status === "ready") {
    return NextResponse.json({ videoId: video.id, status: "ready" });
  }
  if (video.status === "uploading") {
    return NextResponse.json(
      { error: "This video is still uploading." },
      { status: 409 },
    );
  }

  const dir = videoDir(video.id);
  const sourcePath = path.join(dir, "source");

  if (!existsSync(sourcePath)) {
    await db
      .update(videos)
      .set({
        status: "failed",
        errorMessage: "The source file is missing. Upload the video again.",
        updatedAt: new Date(),
      })
      .where(eq(videos.id, video.id));
    return NextResponse.json(
      { error: "The source file is missing. Upload the video again." },
      { status: 409 },
    );
  }

  await db
    .update(videos)
    .set({ status: "processing", errorMessage: null, updatedAt: new Date() })
    .where(eq(videos.id, video.id));

  try {
    const result = await transcodeToHls(sourcePath, dir);
    const thumbnailPath = path.join(dir, "thumbnail.jpg");
    await extractThumbnail(sourcePath, thumbnailPath);
    await extractWaveform(sourcePath, path.join(dir, "waveform.jpg"));
    await generateThumbnailVariants(thumbnailPath, dir).catch(() => []);

    await db.delete(videoAssets).where(eq(videoAssets.videoId, video.id));
    await db.insert(videoAssets).values([
      ...result.renditions.map((rendition) => ({
        videoId: video.id,
        kind: "rendition" as const,
        url: `/api/videos/${video.id}/hls/stream_${rendition.name}/index.m3u8`,
        width: rendition.width || null,
        height: rendition.height,
        bitrate: rendition.bitrate,
      })),
      {
        videoId: video.id,
        kind: "thumbnail" as const,
        url: `/api/videos/${video.id}/thumbnail`,
      },
      {
        videoId: video.id,
        kind: "waveform" as const,
        url: `/api/videos/${video.id}/hls/waveform.jpg`,
      },
    ]);

    await db
      .update(videos)
      .set({
        status: "ready",
        durationSeconds: result.durationSeconds,
        thumbnailUrl: `/api/videos/${video.id}/thumbnail`,
        playbackUrl: `/api/videos/${video.id}/hls/master.m3u8`,
        publishedAt: video.visibility === "public" ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(videos.id, video.id));

    return NextResponse.json({ videoId: video.id, status: "ready" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Transcoding failed.";
    await db
      .update(videos)
      .set({ status: "failed", errorMessage: message, updatedAt: new Date() })
      .where(eq(videos.id, video.id));
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

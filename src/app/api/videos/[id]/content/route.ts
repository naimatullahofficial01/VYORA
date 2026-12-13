import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import path from "node:path";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { videos } from "@/lib/db/schema/app-schema";
import { videoDir, writeBuffer } from "@/lib/video/storage";
import { MAX_UPLOAD_BYTES, looksLikeVideo } from "@/lib/video/validation";

export const maxDuration = 300;

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to upload videos." }, { status: 401 });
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
    return NextResponse.json(
      { error: "This video is managed by the cloud provider." },
      { status: 400 },
    );
  }

  const body = Buffer.from(await request.arrayBuffer());
  if (body.byteLength === 0) {
    return NextResponse.json({ error: "The uploaded file was empty." }, { status: 400 });
  }
  if (body.byteLength > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: "Files must be 2 GB or smaller." },
      { status: 413 },
    );
  }
  if (!looksLikeVideo(body)) {
    await db
      .update(videos)
      .set({
        status: "failed",
        errorMessage: "The uploaded file is not a valid video.",
        updatedAt: new Date(),
      })
      .where(eq(videos.id, video.id));
    return NextResponse.json(
      { error: "The uploaded file is not a valid video." },
      { status: 400 },
    );
  }

  const sourcePath = path.join(videoDir(video.id), "source");
  await writeBuffer(sourcePath, body);

  await db
    .update(videos)
    .set({
      originalSizeBytes: body.byteLength,
      status: "processing",
      updatedAt: new Date(),
    })
    .where(eq(videos.id, video.id));

  return NextResponse.json({ videoId: video.id, status: "processing" });
}

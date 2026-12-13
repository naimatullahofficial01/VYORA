import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { videos, videoCaptions } from "@/lib/db/schema/app-schema";
import { listVideoCaptions } from "@/lib/queries";
import { captionFile, writeBuffer } from "@/lib/video/storage";

export const maxDuration = 60;

const metadataSchema = z.object({
  language: z
    .string()
    .trim()
    .regex(/^[a-zA-Z]{2,3}(-[a-zA-Z]{2,4})?$/, "Use a language code like en or en-US."),
  label: z.string().trim().min(1).max(60),
});

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const video = await db.query.videos.findFirst({
    where: eq(videos.id, id),
    with: { channel: true },
  });
  if (!video) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  const session = await auth.api.getSession({ headers: request.headers });
  const isOwner = session?.user.id === video.channel.userId;
  if (video.visibility !== "public" && !isOwner) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  const captions = await listVideoCaptions(id);
  return NextResponse.json({ captions });
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to upload captions." },
      { status: 401 },
    );
  }

  const { id } = await params;
  const video = await db.query.videos.findFirst({
    where: eq(videos.id, id),
    with: { channel: true },
  });
  if (!video || video.channel.userId !== session.user.id) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  const url = new URL(request.url);
  const parsed = metadataSchema.safeParse({
    language: url.searchParams.get("language") ?? "",
    label: url.searchParams.get("label") ?? "",
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid caption metadata." },
      { status: 400 },
    );
  }

  const body = Buffer.from(await request.arrayBuffer());
  if (body.byteLength === 0) {
    return NextResponse.json(
      { error: "The caption file was empty." },
      { status: 400 },
    );
  }
  if (!body.toString("utf8").trimStart().startsWith("WEBVTT")) {
    return NextResponse.json(
      { error: "Caption files must be in the WebVTT format." },
      { status: 400 },
    );
  }

  const { language, label } = parsed.data;
  const target = captionFile(id, language);
  await writeBuffer(target, body);

  const captionUrl = `/api/videos/${id}/captions/${language}.vtt`;

  const [saved] = await db
    .insert(videoCaptions)
    .values({
      videoId: id,
      language,
      label,
      kind: "manual",
      url: captionUrl,
    })
    .onConflictDoUpdate({
      target: [videoCaptions.videoId, videoCaptions.language],
      set: { label, url: captionUrl },
    })
    .returning();

  return NextResponse.json({ caption: saved });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to remove captions." },
      { status: 401 },
    );
  }

  const { id } = await params;
  const video = await db.query.videos.findFirst({
    where: eq(videos.id, id),
    with: { channel: true },
  });
  if (!video || video.channel.userId !== session.user.id) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  const language = new URL(request.url).searchParams.get("language");
  if (!language) {
    return NextResponse.json(
      { error: "Choose a caption to remove." },
      { status: 400 },
    );
  }

  await db
    .delete(videoCaptions)
    .where(
      and(
        eq(videoCaptions.videoId, id),
        eq(videoCaptions.language, language),
      ),
    );

  return NextResponse.json({ ok: true });
}

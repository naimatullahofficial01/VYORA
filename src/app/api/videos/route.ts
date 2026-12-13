import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { normalizeTags } from "@/lib/categories";
import { getOrCreateChannel } from "@/lib/channels";
import { db } from "@/lib/db";
import { videos } from "@/lib/db/schema/app-schema";
import { getVideoProvider } from "@/lib/video";
import { validateUpload } from "@/lib/video/validation";
import { RATE_LIMITS, rateLimit, rateLimitResponse } from "@/lib/rate-limit";

const createSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(5000).default(""),
  fileName: z.string().trim().min(1).max(255),
  contentType: z.string().trim().min(1).max(120),
  sizeBytes: z.number().int().nonnegative().optional(),
  visibility: z.enum(["private", "unlisted", "public"]).default("private"),
  category: z.string().trim().max(40).optional(),
  tags: z.array(z.string()).max(30).default([]),
  format: z.enum(["long", "short"]).default("long"),
});

const querySchema = z.object({
  scope: z.enum(["public", "mine"]).default("public"),
});

export async function GET(request: Request) {
  const parsed = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid query." }, { status: 400 });
  }

  if (parsed.data.scope === "mine") {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) {
      return NextResponse.json({ error: "Sign in to see your videos." }, { status: 401 });
    }
    const channel = await getOrCreateChannel(session.user.id, session.user.name);
    const rows = await db
      .select()
      .from(videos)
      .where(eq(videos.channelId, channel.id))
      .orderBy(desc(videos.createdAt));
    return NextResponse.json({ videos: rows });
  }

  const rows = await db
    .select({
      id: videos.id,
      title: videos.title,
      description: videos.description,
      thumbnailUrl: videos.thumbnailUrl,
      durationSeconds: videos.durationSeconds,
      publishedAt: videos.publishedAt,
      channelId: videos.channelId,
      status: videos.status,
    })
    .from(videos)
    .where(and(eq(videos.visibility, "public"), eq(videos.status, "ready")))
    .orderBy(desc(videos.publishedAt))
    .limit(24);

  return NextResponse.json({ videos: rows });
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to upload videos." }, { status: 401 });
  }

  const limit = rateLimit(`upload:${session.user.id}`, RATE_LIMITS.upload);
  if (!limit.ok) {
    return rateLimitResponse(limit, "You've uploaded a lot recently. Try again shortly.");
  }

  const parsed = createSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid upload details." },
      { status: 400 },
    );
  }

  const validationError = validateUpload({
    fileName: parsed.data.fileName,
    contentType: parsed.data.contentType,
    sizeBytes: parsed.data.sizeBytes ?? null,
  });
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }

  const channel = await getOrCreateChannel(session.user.id, session.user.name);
  const provider = getVideoProvider();

  const [video] = await db
    .insert(videos)
    .values({
      channelId: channel.id,
      title: parsed.data.title,
      description: parsed.data.description,
      category: parsed.data.category ?? "general",
      tags: normalizeTags(parsed.data.tags),
      format: parsed.data.format,
      provider: provider.name,
      originalFileName: parsed.data.fileName,
      originalSizeBytes: parsed.data.sizeBytes ?? null,
      visibility: parsed.data.visibility,
      status: "uploading",
    })
    .returning();

  try {
    const target = await provider.createUploadTarget({
      videoId: video.id,
      fileName: parsed.data.fileName,
      contentType: parsed.data.contentType,
    });

    if (target.providerUid) {
      await db
        .update(videos)
        .set({ sourceUid: target.providerUid })
        .where(eq(videos.id, video.id));
    }

    return NextResponse.json({
      videoId: video.id,
      upload: target,
      provider: provider.name,
    });
  } catch (error) {
    await db.delete(videos).where(eq(videos.id, video.id));
    const message =
      error instanceof Error ? error.message : "Could not start the upload.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

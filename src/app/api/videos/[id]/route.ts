import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { normalizeTags } from "@/lib/categories";
import { db } from "@/lib/db";
import { notifications, series, subscriptions, videos } from "@/lib/db/schema/app-schema";
import { filterNotifiableUserIds } from "@/lib/notification-preferences";
import { getVideoProvider } from "@/lib/video";

const updateSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(5000).optional(),
  visibility: z.enum(["private", "unlisted", "public"]).optional(),
  category: z.string().trim().max(40).optional(),
  tags: z.array(z.string()).max(30).optional(),
  seriesId: z.string().trim().min(1).nullable().optional(),
  seasonNumber: z.number().int().min(0).max(99).nullable().optional(),
  episodeNumber: z.number().int().min(0).max(999).nullable().optional(),
});

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const session = await auth.api.getSession({ headers: request.headers });

  const video = await db.query.videos.findFirst({
    where: eq(videos.id, id),
    with: { channel: true },
  });
  if (!video) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  const isOwner = session?.user.id === video.channel.userId;
  if (video.visibility !== "public" && !isOwner) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  return NextResponse.json({ video });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to edit videos." }, { status: 401 });
  }

  const { id } = await params;
  const video = await db.query.videos.findFirst({
    where: eq(videos.id, id),
    with: { channel: true },
  });
  if (!video || video.channel.userId !== session.user.id) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  const parsed = updateSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid video details." },
      { status: 400 },
    );
  }

  if (parsed.data.seriesId) {
    const owned = await db.query.series.findFirst({
      where: eq(series.id, parsed.data.seriesId),
      with: { channel: true },
    });
    if (!owned || owned.channel.userId !== session.user.id) {
      return NextResponse.json({ error: "Series not found." }, { status: 404 });
    }
  }

  const becamePublic =
    parsed.data.visibility === "public" && video.visibility !== "public";

  const { tags, ...rest } = parsed.data;

  const [updated] = await db
    .update(videos)
    .set({
      ...rest,
      ...(tags ? { tags: normalizeTags(tags) } : {}),
      publishedAt:
        parsed.data.visibility === "public" && !video.publishedAt
          ? new Date()
          : video.publishedAt,
      updatedAt: new Date(),
    })
    .where(eq(videos.id, id))
    .returning();

  if (becamePublic) {
    const subscribers = await db
      .select({ subscriberId: subscriptions.subscriberId })
      .from(subscriptions)
      .where(eq(subscriptions.channelId, video.channelId));

    if (subscribers.length > 0) {
      const recipients = await filterNotifiableUserIds(
        subscribers.map((row) => row.subscriberId),
        "new_video",
      );
      if (recipients.length > 0) {
        await db.insert(notifications).values(
          recipients.map((userId) => ({
            userId,
            kind: "new_video" as const,
            title: `${video.channel.name} published a new video`,
            body: updated.title,
            href: `/watch/${updated.id}`,
            actorName: video.channel.name,
          })),
        );
      }
    }
  }

  return NextResponse.json({ video: updated });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to delete videos." }, { status: 401 });
  }

  const { id } = await params;
  const video = await db.query.videos.findFirst({
    where: eq(videos.id, id),
    with: { channel: true },
  });
  if (!video || video.channel.userId !== session.user.id) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  await db.delete(videos).where(eq(videos.id, id));

  try {
    await getVideoProvider().deleteAsset({
      videoId: video.id,
      providerUid: video.sourceUid ?? undefined,
    });
  } catch {
    // The database record is gone; a stale remote asset is not worth failing on.
  }

  return NextResponse.json({ ok: true });
}

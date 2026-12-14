import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { canNotifyUser } from "@/lib/notification-preferences";
import { RATE_LIMITS, rateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { db } from "@/lib/db";
import { comments, notifications, videos } from "@/lib/db/schema/app-schema";
import { COMMENT_PAGE_SIZE, listVideoCommentsPage } from "@/lib/queries";

const createSchema = z.object({
  body: z.string().trim().min(1).max(2000),
  parentId: z.string().trim().min(1).optional(),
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

  const search = new URL(request.url).searchParams;
  const sortParam = search.get("sort");
  const sort: "newest" | "oldest" | "top" =
    sortParam === "oldest" ? "oldest" : sortParam === "top" ? "top" : "newest";
  const limitParam = Number.parseInt(search.get("limit") ?? "", 10);
  const offsetParam = Number.parseInt(search.get("offset") ?? "", 10);
  const limit = Number.isFinite(limitParam) ? limitParam : COMMENT_PAGE_SIZE;
  const offset = Number.isFinite(offsetParam) ? offsetParam : 0;

  const page = await listVideoCommentsPage({
    videoId: id,
    viewerId: session?.user.id ?? null,
    isOwner,
    sort,
    limit,
    offset,
  });

  return NextResponse.json({
    comments: page.comments,
    total: page.total,
    hasMore: page.hasMore,
    nextOffset: page.nextOffset,
    sort: page.sort,
  });
}
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to comment." },
      { status: 401 },
    );
  }

  const limit = rateLimit(`comment:${session.user.id}`, RATE_LIMITS.comment);
  if (!limit.ok) {
    return rateLimitResponse(limit, "You're commenting too fast. Wait a moment and try again.");
  }

  const { id: videoId } = await params;

  const parsed = createSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid comment." },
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

  let parentAuthorId: string | null = null;
  if (parsed.data.parentId) {
    const parent = await db.query.comments.findFirst({
      where: and(eq(comments.id, parsed.data.parentId), eq(comments.videoId, videoId)),
    });
    if (!parent) {
      return NextResponse.json(
        { error: "The comment you replied to no longer exists." },
        { status: 404 },
      );
    }
    parentAuthorId = parent.authorId;
  }

  const [created] = await db
    .insert(comments)
    .values({
      videoId,
      authorId: session.user.id,
      parentId: parsed.data.parentId ?? null,
      body: parsed.data.body,
      status:
        video.channel.commentHold && video.channel.userId !== session.user.id
          ? "held"
          : "published",
    })
    .returning();

  const recipientId = parsed.data.parentId ? parentAuthorId : video.channel.userId;

  if (recipientId && recipientId !== session.user.id) {
    const kind = parsed.data.parentId ? "reply" : "comment";
    const wantsNotification = await canNotifyUser(recipientId, kind);
    if (wantsNotification) {
      await db.insert(notifications).values({
        userId: recipientId,
        kind,
        title: parsed.data.parentId
          ? `${session.user.name} replied to your comment`
          : `${session.user.name} commented on your video`,
        body: parsed.data.body.slice(0, 140),
        href: `/watch/${videoId}`,
        actorName: session.user.name,
      });
    }
  }

  return NextResponse.json({
    comment: {
      id: created.id,
      status: created.status,
      videoId: created.videoId,
      parentId: created.parentId,
      body: created.body,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
      likeCount: 0,
      viewerLiked: false,
      author: {
        id: session.user.id,
        name: session.user.name,
        image: session.user.image ?? null,
      },
    },
  });
}

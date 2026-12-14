import { and, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  commentLikes,
  comments,
  notifications,
} from "@/lib/db/schema/app-schema";
import { canNotifyUser } from "@/lib/notification-preferences";

async function loadComment(id: string) {
  return db.query.comments.findFirst({ where: eq(comments.id, id) });
}

async function likeCount(commentId: string) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(commentLikes)
    .where(eq(commentLikes.commentId, commentId));
  return row?.count ?? 0;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to like comments." }, { status: 401 });
  }

  const { id } = await params;
  const comment = await loadComment(id);
  if (!comment || comment.status === "removed") {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }

  const inserted = await db
    .insert(commentLikes)
    .values({ commentId: id, userId: session.user.id })
    .onConflictDoNothing()
    .returning({ id: commentLikes.id });

  if (
    inserted.length > 0 &&
    comment.authorId !== session.user.id &&
    (await canNotifyUser(comment.authorId, "comment_like"))
  ) {
    await db
      .insert(notifications)
      .values({
        userId: comment.authorId,
        kind: "comment_like",
        title: `${session.user.name} liked your comment`,
        body: comment.body.slice(0, 140),
        href: `/watch/${comment.videoId}`,
        actorName: session.user.name,
        sourceCommentId: id,
      })
      .onConflictDoNothing();
  }

  return NextResponse.json({ liked: true, likeCount: await likeCount(id) });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to like comments." }, { status: 401 });
  }

  const { id } = await params;
  await db
    .delete(commentLikes)
    .where(and(eq(commentLikes.commentId, id), eq(commentLikes.userId, session.user.id)));

  const remaining = await likeCount(id);
  if (remaining === 0) {
    await db
      .delete(notifications)
      .where(eq(notifications.sourceCommentId, id));
  }

  return NextResponse.json({ liked: false, likeCount: remaining });
}

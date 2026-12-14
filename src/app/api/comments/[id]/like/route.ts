import { and, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { commentLikes, comments } from "@/lib/db/schema/app-schema";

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

  await db
    .insert(commentLikes)
    .values({ commentId: id, userId: session.user.id })
    .onConflictDoNothing();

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

  return NextResponse.json({ liked: false, likeCount: await likeCount(id) });
}

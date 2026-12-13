import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { comments, videos } from "@/lib/db/schema/app-schema";

const updateSchema = z.union([
  z.object({ body: z.string().trim().min(1).max(2000) }),
  z.object({ status: z.enum(["published", "held", "removed"]) }),
]);

async function loadCommentWithOwner(id: string) {
  const comment = await db.query.comments.findFirst({
    where: eq(comments.id, id),
  });
  if (!comment) return null;
  const video = await db.query.videos.findFirst({
    where: eq(videos.id, comment.videoId),
    with: { channel: true },
  });
  return { comment, ownerId: video?.channel.userId ?? null };
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to edit comments." },
      { status: 401 },
    );
  }

  const { id } = await params;
  const loaded = await loadCommentWithOwner(id);
  if (!loaded) {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }

  const { comment, ownerId } = loaded;
  const isAuthor = comment.authorId === session.user.id;
  const isOwner = ownerId === session.user.id;

  const parsed = updateSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid comment." },
      { status: 400 },
    );
  }

  if ("body" in parsed.data) {
    if (!isAuthor) {
      return NextResponse.json({ error: "Comment not found." }, { status: 404 });
    }
    const [updated] = await db
      .update(comments)
      .set({ body: parsed.data.body, updatedAt: new Date() })
      .where(eq(comments.id, id))
      .returning();
    return NextResponse.json({ comment: updated });
  }

  if (!isOwner) {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }

  const [updated] = await db
    .update(comments)
    .set({ status: parsed.data.status, updatedAt: new Date() })
    .where(eq(comments.id, id))
    .returning();

  return NextResponse.json({
    comment: {
      id: updated.id,
      status: updated.status,
      reportedCount: updated.reportedCount,
    },
  });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to delete comments." },
      { status: 401 },
    );
  }

  const { id } = await params;
  const loaded = await loadCommentWithOwner(id);
  if (!loaded) {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }

  const { comment, ownerId } = loaded;
  const canDelete =
    comment.authorId === session.user.id || ownerId === session.user.id;
  if (!canDelete) {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }

  await db.delete(comments).where(eq(comments.id, id));
  return NextResponse.json({ ok: true });
}

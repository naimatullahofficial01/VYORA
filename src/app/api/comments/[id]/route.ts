import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { comments } from "@/lib/db/schema/app-schema";

const updateSchema = z.object({
  body: z.string().trim().min(1).max(2000),
});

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
  const existing = await db.query.comments.findFirst({
    where: eq(comments.id, id),
  });
  if (!existing) {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }
  if (existing.authorId !== session.user.id) {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }

  const parsed = updateSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid comment." },
      { status: 400 },
    );
  }

  const [updated] = await db
    .update(comments)
    .set({ body: parsed.data.body, updatedAt: new Date() })
    .where(eq(comments.id, id))
    .returning();

  return NextResponse.json({ comment: updated });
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
  const existing = await db.query.comments.findFirst({
    where: eq(comments.id, id),
  });
  if (!existing) {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }
  if (existing.authorId !== session.user.id) {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }

  await db.delete(comments).where(eq(comments.id, id));
  return NextResponse.json({ ok: true });
}

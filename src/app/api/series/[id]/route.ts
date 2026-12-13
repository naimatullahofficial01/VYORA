import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { series } from "@/lib/db/schema/app-schema";

const updateSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(2000).optional(),
});

async function loadOwnedSeries(seriesId: string, userId: string) {
  const row = await db.query.series.findFirst({
    where: eq(series.id, seriesId),
    with: { channel: true },
  });
  if (!row || row.channel.userId !== userId) return null;
  return row;
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to edit series." }, { status: 401 });
  }

  const { id } = await params;
  const owned = await loadOwnedSeries(id, session.user.id);
  if (!owned) {
    return NextResponse.json({ error: "Series not found." }, { status: 404 });
  }

  const parsed = updateSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid series update." },
      { status: 400 },
    );
  }

  const [updated] = await db
    .update(series)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(series.id, id))
    .returning();

  return NextResponse.json({ series: updated });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to delete series." }, { status: 401 });
  }

  const { id } = await params;
  const owned = await loadOwnedSeries(id, session.user.id);
  if (!owned) {
    return NextResponse.json({ error: "Series not found." }, { status: 404 });
  }

  await db.delete(series).where(eq(series.id, id));
  return NextResponse.json({ ok: true });
}

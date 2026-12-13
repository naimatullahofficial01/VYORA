import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { getOrCreateChannel } from "@/lib/channels";
import { db } from "@/lib/db";
import { series } from "@/lib/db/schema/app-schema";
import { listChannelSeries } from "@/lib/queries";

const createSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).optional().default(""),
});

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to see your series." }, { status: 401 });
  }

  const channel = await getOrCreateChannel(session.user.id, session.user.name);
  const rows = await listChannelSeries(channel.id);
  return NextResponse.json({ series: rows });
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to create a series." }, { status: 401 });
  }

  const parsed = createSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid series details." },
      { status: 400 },
    );
  }

  const channel = await getOrCreateChannel(session.user.id, session.user.name);

  const existing = await db.query.series.findFirst({
    where: (table, { and, eq }) =>
      and(eq(table.channelId, channel.id), eq(table.title, parsed.data.title)),
  });
  if (existing) {
    return NextResponse.json(
      { error: "You already have a series with that title." },
      { status: 409 },
    );
  }

  const [created] = await db
    .insert(series)
    .values({
      channelId: channel.id,
      title: parsed.data.title,
      description: parsed.data.description,
    })
    .returning();

  return NextResponse.json({ series: created }, { status: 201 });
}

import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { getOrCreateChannel } from "@/lib/channels";
import { db } from "@/lib/db";
import { channels } from "@/lib/db/schema/app-schema";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(1000).optional(),
  handle: z
    .string()
    .trim()
    .min(3)
    .max(30)
    .regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers and hyphens only.")
    .optional(),
  commentHold: z.boolean().optional(),
});

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to see your channel." }, { status: 401 });
  }
  const channel = await getOrCreateChannel(session.user.id, session.user.name);
  return NextResponse.json({ channel });
}

export async function PATCH(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to edit your channel." }, { status: 401 });
  }

  const parsed = updateSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid channel details." },
      { status: 400 },
    );
  }

  const channel = await getOrCreateChannel(session.user.id, session.user.name);

  if (parsed.data.handle && parsed.data.handle !== channel.handle) {
    const taken = await db.query.channels.findFirst({
      where: eq(channels.handle, parsed.data.handle),
    });
    if (taken) {
      return NextResponse.json(
        { error: "That handle is already taken." },
        { status: 409 },
      );
    }
  }

  const [updated] = await db
    .update(channels)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(channels.id, channel.id))
    .returning();

  return NextResponse.json({ channel: updated });
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { subscriptions, channels } from "@/lib/db/schema/app-schema";
import { listSubscribedChannels } from "@/lib/queries";
import { and, eq } from "drizzle-orm";

const toggleSchema = z.object({
  channelId: z.string().trim().min(1),
  subscribe: z.boolean().optional(),
});

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to see your subscriptions." },
      { status: 401 },
    );
  }

  const channels = await listSubscribedChannels(session.user.id);
  return NextResponse.json({ channels });
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to subscribe to channels." },
      { status: 401 },
    );
  }

  const parsed = toggleSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid subscription." },
      { status: 400 },
    );
  }

  const { channelId } = parsed.data;
  const channel = await db.query.channels.findFirst({
    where: eq(channels.id, channelId),
  });
  if (!channel) {
    return NextResponse.json({ error: "Channel not found." }, { status: 404 });
  }
  if (channel.userId === session.user.id) {
    return NextResponse.json(
      { error: "You cannot subscribe to your own channel." },
      { status: 400 },
    );
  }

  const existing = await db.query.subscriptions.findFirst({
    where: and(
      eq(subscriptions.subscriberId, session.user.id),
      eq(subscriptions.channelId, channelId),
    ),
  });

  const shouldSubscribe = parsed.data.subscribe ?? !existing;

  if (shouldSubscribe && !existing) {
    await db.insert(subscriptions).values({
      subscriberId: session.user.id,
      channelId,
    });
  } else if (!shouldSubscribe && existing) {
    await db
      .delete(subscriptions)
      .where(
        and(
          eq(subscriptions.subscriberId, session.user.id),
          eq(subscriptions.channelId, channelId),
        ),
      );
  }

  return NextResponse.json({ subscribed: shouldSubscribe });
}

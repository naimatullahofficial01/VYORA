import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { videos, videoViews } from "@/lib/db/schema/app-schema";
import { countViews } from "@/lib/queries";
import { classifyTraffic, sanitizeUtmSource } from "@/lib/traffic";

const viewSchema = z.object({
  viewerKey: z.string().trim().min(8).max(120),
  referrer: z.string().trim().max(2000).optional(),
  utmSource: z.string().trim().max(120).optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: videoId } = await params;

  const video = await db.query.videos.findFirst({
    where: eq(videos.id, videoId),
    with: { channel: true },
  });
  if (!video) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  const session = await auth.api.getSession({ headers: request.headers });
  if (video.visibility !== "public" && video.channel.userId !== session?.user.id) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  const parsed = viewSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid viewer key." },
      { status: 400 },
    );
  }

  // Signed-in viewers are keyed by their account so the same person is never
  // counted twice, even across devices. Anonymous viewers use the browser
  // key stored in local storage.
  const viewerKey = session
    ? `user:${session.user.id}`
    : parsed.data.viewerKey;

  const siteHost =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const traffic = classifyTraffic({
    referrer: parsed.data.referrer,
    siteHost,
  });

  const inserted = await db
    .insert(videoViews)
    .values({
      videoId,
      userId: session?.user.id ?? null,
      viewerKey,
      source: traffic.source,
      sourceHost: traffic.sourceHost,
      utmSource: sanitizeUtmSource(parsed.data.utmSource),
      viewedAt: new Date(),
    })
    .onConflictDoNothing({
      target: [videoViews.videoId, videoViews.viewerKey],
    })
    .returning({ id: videoViews.id });

  const views = await countViews(videoId);

  return NextResponse.json({
    recorded: inserted.length > 0,
    views,
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: videoId } = await params;
  const video = await db.query.videos.findFirst({
    where: eq(videos.id, videoId),
  });
  if (!video) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }
  const views = await countViews(videoId);
  return NextResponse.json({ views });
}

import { and, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { commentReports, comments, videos } from "@/lib/db/schema/app-schema";
import { RATE_LIMITS, rateLimit, rateLimitResponse } from "@/lib/rate-limit";

const reportSchema = z.object({
  reason: z.string().trim().max(500).optional().default(""),
});

const AUTO_HOLD_THRESHOLD = 3;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to report a comment." }, { status: 401 });
  }

  const limit = rateLimit(`report:${session.user.id}`, RATE_LIMITS.saved);
  if (!limit.ok) {
    return rateLimitResponse(limit, "Too many reports. Try again shortly.");
  }

  const { id } = await params;
  const comment = await db.query.comments.findFirst({
    where: eq(comments.id, id),
  });
  if (!comment || comment.status === "removed") {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }
  if (comment.authorId === session.user.id) {
    return NextResponse.json(
      { error: "You cannot report your own comment." },
      { status: 400 },
    );
  }

  const parsed = reportSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid report." },
      { status: 400 },
    );
  }

  const existing = await db.query.commentReports.findFirst({
    where: and(
      eq(commentReports.commentId, id),
      eq(commentReports.reporterId, session.user.id),
    ),
  });
  if (existing) {
    return NextResponse.json(
      { error: "You already reported this comment.", reportedCount: comment.reportedCount },
      { status: 409 },
    );
  }

  await db.insert(commentReports).values({
    commentId: id,
    reporterId: session.user.id,
    reason: parsed.data.reason,
  });

  const [updated] = await db
    .update(comments)
    .set({
      reportedCount: sql`${comments.reportedCount} + 1`,
      status:
        comment.reportedCount + 1 >= AUTO_HOLD_THRESHOLD && comment.status === "published"
          ? "held"
          : comment.status,
      updatedAt: new Date(),
    })
    .where(eq(comments.id, id))
    .returning();

  return NextResponse.json({
    reported: true,
    reportedCount: updated.reportedCount,
    status: updated.status,
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to view reports." }, { status: 401 });
  }

  const { id } = await params;
  const comment = await db.query.comments.findFirst({
    where: eq(comments.id, id),
    with: { reports: true },
  });
  if (!comment) {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }

  const video = await db.query.videos.findFirst({
    where: eq(videos.id, comment.videoId),
    with: { channel: true },
  });
  const isOwner = video?.channel.userId === session.user.id;
  if (!isOwner && comment.authorId !== session.user.id) {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }

  return NextResponse.json({
    reportedCount: comment.reportedCount,
    status: comment.status,
    reports: comment.reports.map((report) => ({
      id: report.id,
      reason: report.reason,
      createdAt: report.createdAt,
    })),
  });
}

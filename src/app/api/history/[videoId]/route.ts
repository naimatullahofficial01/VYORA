import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { RATE_LIMITS, rateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { removeWatchHistoryEntry } from "@/lib/queries";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ videoId: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to manage your watch history." },
      { status: 401 },
    );
  }

  const limit = rateLimit(`history:delete:${session.user.id}`, RATE_LIMITS.history);
  if (!limit.ok) {
    return rateLimitResponse(limit, "Too many history changes. Try again shortly.");
  }

  const { videoId } = await params;
  const removed = await removeWatchHistoryEntry(session.user.id, videoId);
  if (!removed) {
    return NextResponse.json(
      { error: "This video is not in your history." },
      { status: 404 },
    );
  }

  return NextResponse.json({ ok: true });
}

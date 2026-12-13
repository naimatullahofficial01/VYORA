import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { RATE_LIMITS, rateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { clearWatchHistory, listWatchHistory } from "@/lib/queries";

const querySchema = z.object({
  scope: z.enum(["history"]).default("history"),
});

export async function GET(request: Request) {
  const parsed = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid query." }, { status: 400 });
  }

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to see your watch history." },
      { status: 401 },
    );
  }

  const entries = await listWatchHistory(session.user.id);
  return NextResponse.json({ entries });
}

export async function DELETE(request: Request) {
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

  const removed = await clearWatchHistory(session.user.id);
  return NextResponse.json({ ok: true, removed });
}

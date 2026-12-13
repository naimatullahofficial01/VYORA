import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { listWatchHistory } from "@/lib/queries";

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

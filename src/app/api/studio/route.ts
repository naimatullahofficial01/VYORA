import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getOrCreateChannel } from "@/lib/channels";
import { getChannelTotals, getStudioStats, getViewsOverTime } from "@/lib/queries";

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to view your studio analytics." },
      { status: 401 },
    );
  }

  const channel = await getOrCreateChannel(session.user.id, session.user.name);

  const [totals, stats, viewsOverTime] = await Promise.all([
    getChannelTotals(channel.id),
    getStudioStats(channel.id),
    getViewsOverTime(channel.id, 30),
  ]);

  return NextResponse.json({
    channel: { id: channel.id, name: channel.name, handle: channel.handle },
    totals,
    stats,
    viewsOverTime,
  });
}

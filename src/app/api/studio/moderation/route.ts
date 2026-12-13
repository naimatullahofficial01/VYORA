import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getOrCreateChannel } from "@/lib/channels";
import { listModerationComments } from "@/lib/queries";

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to view moderation." }, { status: 401 });
  }

  const channel = await getOrCreateChannel(session.user.id, session.user.name);
  const rows = await listModerationComments(channel.id);
  return NextResponse.json({ comments: rows });
}

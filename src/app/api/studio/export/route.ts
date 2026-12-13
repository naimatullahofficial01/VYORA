import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getOrCreateChannel } from "@/lib/channels";
import { csvResponse, toCsv } from "@/lib/csv";
import { getStudioExportRows } from "@/lib/queries";

const RANGES = new Set([7, 28, 90]);

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to export analytics." },
      { status: 401 },
    );
  }

  const rangeParam = Number(new URL(request.url).searchParams.get("range"));
  const range = RANGES.has(rangeParam) ? rangeParam : 28;

  const channel = await getOrCreateChannel(session.user.id, session.user.name);
  const rows = await getStudioExportRows(channel.id, range);

  const csv = toCsv([
    [
      "video_id",
      "title",
      "status",
      "visibility",
      "format",
      "category",
      "published_at",
      `views_${range}d`,
      "views_all_time",
      "likes",
      "dislikes",
      "comments",
      "watch_seconds",
    ],
    ...rows.map((row) => [
      row.id,
      row.title,
      row.status,
      row.visibility,
      row.format,
      row.category,
      row.publishedAt ? row.publishedAt.toISOString() : "",
      row.viewsInRange,
      row.viewsAllTime,
      row.likes,
      row.dislikes,
      row.comments,
      row.watchSeconds,
    ]),
  ]);

  const stamp = new Date().toISOString().slice(0, 10);
  return csvResponse(csv, `vyora-${channel.handle}-${range}d-${stamp}.csv`);
}

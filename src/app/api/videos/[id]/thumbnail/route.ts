import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { videoDir } from "@/lib/video/storage";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const target = path.join(videoDir(id), "thumbnail.jpg");

  try {
    const stats = await stat(target);
    const stream = Readable.toWeb(createReadStream(target)) as unknown as ReadableStream;
    return new NextResponse(stream, {
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Length": String(stats.size),
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}

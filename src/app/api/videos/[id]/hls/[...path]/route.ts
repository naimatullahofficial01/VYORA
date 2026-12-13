import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { videoDir } from "@/lib/video/storage";

const CONTENT_TYPES: Record<string, string> = {
  ".m3u8": "application/vnd.apple.mpegurl",
  ".ts": "video/mp2t",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; path: string[] }> },
) {
  const { id, path: segments } = await params;
  const relative = segments.join("/");
  const target = path.resolve(videoDir(id), relative);

  if (!target.startsWith(path.resolve(videoDir(id)))) {
    return NextResponse.json({ error: "Invalid path." }, { status: 400 });
  }

  try {
    const stats = await stat(target);
    if (!stats.isFile()) throw new Error("Not a file");

    const stream = Readable.toWeb(
      createReadStream(target),
    ) as unknown as ReadableStream;

    return new NextResponse(stream, {
      headers: {
        "Content-Type": CONTENT_TYPES[path.extname(target)] ?? "application/octet-stream",
        "Content-Length": String(stats.size),
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}

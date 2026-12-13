import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { videoDir } from "@/lib/video/storage";
import {
  isThumbnailSize,
  thumbnailVariantPath,
} from "@/lib/video/thumbnails";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const size = new URL(request.url).searchParams.get("size");
  if (size !== null && !isThumbnailSize(size)) {
    return NextResponse.json(
      { error: "Unknown thumbnail size. Use sm, md or lg." },
      { status: 400 },
    );
  }

  const dir = videoDir(id);
  const variant = size ? thumbnailVariantPath(dir, size) : null;
  const candidates = [
    ...(variant ? [variant] : []),
    path.join(dir, "thumbnail.jpg"),
  ];

  for (const target of candidates) {
    try {
      const stats = await stat(target);
      if (!stats.isFile()) continue;
      const stream = Readable.toWeb(
        createReadStream(target),
      ) as unknown as ReadableStream;
      return new NextResponse(stream, {
        headers: {
          "Content-Type": "image/jpeg",
          "Content-Length": String(stats.size),
          "Cache-Control": "public, max-age=86400",
        },
      });
    } catch {
      continue;
    }
  }

  return NextResponse.json({ error: "Not found." }, { status: 404 });
}

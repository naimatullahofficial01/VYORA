import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { captionFile } from "@/lib/video/storage";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; language: string }> },
) {
  const { id, language } = await params;
  const target = captionFile(id, language.replace(/\.vtt$/, ""));

  try {
    const stats = await stat(target);
    const stream = Readable.toWeb(
      createReadStream(target),
    ) as unknown as ReadableStream;

    return new NextResponse(stream, {
      headers: {
        "Content-Type": "text/vtt; charset=utf-8",
        "Content-Length": String(stats.size),
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}

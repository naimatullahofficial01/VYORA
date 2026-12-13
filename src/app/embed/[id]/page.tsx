import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { VideoPlayer } from "@/components/video-player";
import { db } from "@/lib/db";
import { videos } from "@/lib/db/schema/app-schema";
import { listVideoCaptions } from "@/lib/queries";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const video = await db.query.videos.findFirst({
    where: eq(videos.id, id),
    with: { channel: true },
  });
  if (!video) return { title: "Embed" };
  return {
    title: `${video.title} · VYORA`,
    robots: { index: false, follow: false },
  };
}

export default async function EmbedPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const video = await db.query.videos.findFirst({
    where: eq(videos.id, id),
    with: { channel: true },
  });
  if (!video || video.visibility !== "public" || video.status !== "ready") {
    notFound();
  }

  const captionRows = await listVideoCaptions(video.id);
  const captions = captionRows.map((caption) => ({
    src: caption.url,
    language: caption.language,
    label: caption.label,
  }));

  return (
    <main className="fixed inset-0 z-50 flex flex-col bg-black">
      <div className="min-h-0 flex-1">
        <VideoPlayer
          src={video.playbackUrl ?? ""}
          poster={video.thumbnailUrl}
          captions={captions}
        />
      </div>
      <div className="flex items-center justify-between gap-2 bg-black px-3 py-2 text-xs text-white/80">
        <span className="line-clamp-1">{video.title}</span>
        <Link
          href={`/watch/${video.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 font-semibold text-white hover:underline"
        >
          Watch on VYORA
        </Link>
      </div>
    </main>
  );
}

import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { VideoPlayer } from "@/components/video-player";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { videos } from "@/lib/db/schema/app-schema";
import { headers } from "next/headers";

export default async function WatchPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const video = await db.query.videos.findFirst({
    where: eq(videos.id, id),
    with: { channel: true },
  });
  if (!video) notFound();

  const session = await auth.api.getSession({ headers: await headers() });
  const isOwner = session?.user.id === video.channel.userId;
  if (video.visibility !== "public" && !isOwner) notFound();

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8">
      {video.status === "ready" && video.playbackUrl ? (
        <VideoPlayer src={video.playbackUrl} poster={video.thumbnailUrl} />
      ) : (
        <div className="flex aspect-video w-full items-center justify-center rounded-lg bg-muted text-sm text-muted-foreground">
          {video.status === "failed"
            ? "This video could not be processed."
            : "This video is still processing."}
        </div>
      )}

      <h1 className="mt-5 text-xl font-semibold tracking-tight">{video.title}</h1>

      <div className="mt-3 flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-full bg-muted text-sm font-medium">
          {video.channel.name.slice(0, 1).toUpperCase()}
        </div>
        <div>
          <p className="text-sm font-medium">{video.channel.name}</p>
          <p className="text-xs text-muted-foreground">@{video.channel.handle}</p>
        </div>
      </div>

      {video.description ? (
        <p className="mt-5 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
          {video.description}
        </p>
      ) : null}
    </main>
  );
}

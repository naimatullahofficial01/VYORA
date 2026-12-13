import { formatDistanceToNow } from "date-fns";
import Link from "next/link";
import { AlertCircle, PlayCircle, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { db } from "@/lib/db";
import { channels, videos } from "@/lib/db/schema/app-schema";
import { desc, eq } from "drizzle-orm";

export default async function HomePage() {
  const rows = await db
    .select({
      id: videos.id,
      title: videos.title,
      thumbnailUrl: videos.thumbnailUrl,
      durationSeconds: videos.durationSeconds,
      publishedAt: videos.publishedAt,
      channelName: channels.name,
      channelHandle: channels.handle,
    })
    .from(videos)
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(eq(videos.visibility, "public"))
    .orderBy(desc(videos.publishedAt))
    .limit(24);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Latest videos</h1>

      {rows.length === 0 ? (
        <Empty className="mt-8 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Video className="size-6" />
            </EmptyMedia>
            <EmptyTitle>No public videos yet</EmptyTitle>
            <EmptyDescription>
              Upload your first video and publish it to see it here.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <div className="flex gap-2">
              <Button asChild size="sm">
                <Link href="/upload">Upload a video</Link>
              </Button>
            </div>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((video) => (
            <Card key={video.id} className="overflow-hidden pt-0">
              <Link href={`/watch/${video.id}`} className="block">
                <div className="relative aspect-video w-full bg-muted">
                  {video.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center text-muted-foreground">
                      <PlayCircle className="size-10" />
                    </div>
                  )}
                </div>
              </Link>
              <CardContent className="flex gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/watch/${video.id}`}
                    className="line-clamp-2 text-sm font-medium hover:underline"
                  >
                    {video.title}
                  </Link>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {video.channelName}
                  </p>
                  {video.publishedAt ? (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatDistanceToNow(video.publishedAt, { addSuffix: true })}
                    </p>
                  ) : null}
                </div>
                {video.durationSeconds ? (
                  <span className="shrink-0 rounded bg-black/70 px-1.5 py-0.5 text-xs text-white">
                    {formatDuration(video.durationSeconds)}
                  </span>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}

function formatDuration(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const paddedSeconds = String(seconds).padStart(2, "0");
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${paddedSeconds}`;
  return `${minutes}:${paddedSeconds}`;
}

export function WatchError({ message }: { message: string }) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
      <AlertCircle className="size-4 shrink-0" />
      {message}
    </div>
  );
}

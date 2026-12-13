import { formatDistanceToNow } from "date-fns";
import Link from "next/link";
import type { ReactNode } from "react";
import { PlayCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export type VideoCardData = {
  id: string;
  title: string;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  publishedAt: Date | null;
  channelName: string;
  channelHandle: string;
  viewCount?: number;
};

function formatViews(count: number) {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(count);
}

const THUMBNAIL_WIDTHS = [
  ["sm", 320],
  ["md", 640],
  ["lg", 1280],
] as const;

function thumbnailSrcSet(url: string | null) {
  if (!url || !url.startsWith("/api/videos/") || !url.endsWith("/thumbnail")) {
    return null;
  }
  return THUMBNAIL_WIDTHS.map(([size, width]) => `${url}?size=${size} ${width}w`).join(", ");
}

export function VideoCard({
  video,
  action,
}: {
  video: VideoCardData;
  action?: ReactNode;
}) {
  const srcSet = thumbnailSrcSet(video.thumbnailUrl);
  return (
    <Card className="group overflow-hidden pt-0">
      <Link href={`/watch/${video.id}`} className="block">
        <div className="relative aspect-video w-full bg-muted">
          {video.thumbnailUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={video.thumbnailUrl}
              srcSet={srcSet ?? undefined}
              sizes={
                srcSet
                  ? "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 320px"
                  : undefined
              }
              alt={video.title}
              width={640}
              height={360}
              loading="lazy"
              decoding="async"
              className="size-full object-cover"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-muted-foreground">
              <PlayCircle className="size-10" />
            </div>
          )}
          {video.durationSeconds ? (
            <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-xs font-medium text-white">
              {formatDuration(video.durationSeconds)}
            </span>
          ) : null}
        </div>
      </Link>
      <CardContent className="flex gap-3 p-4">
        <div className="min-w-0 flex-1">
          <Link
            href={`/watch/${video.id}`}
            className="line-clamp-2 text-sm font-medium leading-snug hover:underline"
          >
            {video.title}
          </Link>
          <Link
            href={`/channel/${video.channelHandle}`}
            className="mt-1 block truncate text-xs text-muted-foreground hover:text-foreground hover:underline"
          >
            {video.channelName}
          </Link>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {video.publishedAt
              ? formatDistanceToNow(video.publishedAt, { addSuffix: true })
              : "Draft"}
          </p>
          {typeof video.viewCount === "number" ? (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {formatViews(video.viewCount)}{" "}
              {video.viewCount === 1 ? "view" : "views"}
            </p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </CardContent>
    </Card>
  );
}

export function VideoCardSkeleton() {
  return (
    <Card className="overflow-hidden pt-0">
      <div className="aspect-video w-full bg-muted" />
      <CardContent className="space-y-2 p-4">
        <div className="h-4 w-3/4 rounded bg-muted" />
        <div className="h-3 w-1/3 rounded bg-muted" />
      </CardContent>
    </Card>
  );
}

export function formatDuration(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const paddedSeconds = String(seconds).padStart(2, "0");
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${paddedSeconds}`;
  return `${minutes}:${paddedSeconds}`;
}

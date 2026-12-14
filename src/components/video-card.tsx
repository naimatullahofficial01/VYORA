import { formatDistanceToNow } from "date-fns";
import Link from "next/link";
import type { ReactNode } from "react";
import { Play } from "lucide-react";

export type VideoCardData = {
  id: string;
  title: string;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  publishedAt: Date | null;
  channelName: string;
  channelHandle: string;
  viewCount?: number;
  progressPercent?: number;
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
  const meta = [
    typeof video.viewCount === "number"
      ? `${formatViews(video.viewCount)} ${video.viewCount === 1 ? "view" : "views"}`
      : null,
    video.publishedAt
      ? formatDistanceToNow(video.publishedAt, { addSuffix: true })
      : "Draft",
  ].filter(Boolean);

  return (
    <article className="media-card group">
      <Link href={`/watch/${video.id}`} className="block">
        <div className="relative aspect-video w-full overflow-hidden bg-muted">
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
              className="media-zoom size-full object-cover"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-muted-foreground">
              <Play className="size-10" />
            </div>
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-300 group-hover:opacity-100">
            <span className="flex size-12 items-center justify-center rounded-full bg-background/90 text-foreground shadow-lg backdrop-blur">
              <Play className="size-5 translate-x-0.5" fill="currentColor" />
            </span>
          </div>
          {video.durationSeconds ? (
            <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white backdrop-blur-sm">
              {formatDuration(video.durationSeconds)}
            </span>
          ) : null}
          {typeof video.progressPercent === "number" && video.progressPercent > 0 ? (
            <div className="absolute inset-x-0 bottom-0 h-1 bg-black/50">
              <div
                className="h-full bg-brand-cyan"
                style={{ width: `${Math.min(100, video.progressPercent)}%` }}
              />
            </div>
          ) : null}
        </div>
      </Link>
      <div className="flex gap-3 p-3.5">
        <Link
          href={`/channel/${video.channelHandle}`}
          aria-label={video.channelName}
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground transition-colors hover:bg-accent"
        >
          {video.channelName.slice(0, 1).toUpperCase()}
        </Link>
        <div className="min-w-0 flex-1">
          <Link
            href={`/watch/${video.id}`}
            className="line-clamp-2 text-sm font-medium leading-snug tracking-tight hover:text-primary"
          >
            {video.title}
          </Link>
          <Link
            href={`/channel/${video.channelHandle}`}
            className="mt-1 block truncate text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            {video.channelName}
          </Link>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
            {meta.map((part, index) => (
              <span key={part} className="inline-flex items-center gap-1.5">
                {index > 0 ? (
                  <span aria-hidden className="size-0.5 rounded-full bg-current opacity-60" />
                ) : null}
                {part}
              </span>
            ))}
          </p>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    </article>
  );
}

export function VideoCardSkeleton() {
  return (
    <article className="media-card">
      <div className="aspect-video w-full animate-pulse bg-muted" />
      <div className="flex gap-3 p-3.5">
        <div className="size-9 shrink-0 animate-pulse rounded-full bg-muted" />
        <div className="flex-1 space-y-2">
          <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
          <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
        </div>
      </div>
    </article>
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

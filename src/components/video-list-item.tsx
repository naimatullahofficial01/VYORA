import { formatDistanceToNow } from "date-fns";
import Link from "next/link";
import { Play } from "lucide-react";
import { formatDuration, type VideoCardData } from "@/components/video-card";

function formatViews(count: number) {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(count);
}

export function VideoListItem({ video }: { video: VideoCardData }) {
  const meta = [
    typeof video.viewCount === "number"
      ? `${formatViews(video.viewCount)} ${video.viewCount === 1 ? "view" : "views"}`
      : null,
    video.publishedAt
      ? formatDistanceToNow(video.publishedAt, { addSuffix: true })
      : "Draft",
  ].filter(Boolean);

  return (
    <Link
      href={`/watch/${video.id}`}
      className="group flex gap-3 rounded-lg p-1.5 transition-colors hover:bg-accent/60"
    >
      <div className="relative aspect-video w-40 shrink-0 overflow-hidden rounded-md bg-muted">
        {video.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={video.thumbnailUrl}
            alt={video.title}
            className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="brand-gradient size-full opacity-80" />
        )}
        {video.durationSeconds ? (
          <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 text-[10px] font-semibold tabular-nums text-white">
            {formatDuration(video.durationSeconds)}
          </span>
        ) : null}
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 transition-opacity group-hover:opacity-100">
          <span className="flex size-8 items-center justify-center rounded-full bg-background/90 text-foreground shadow">
            <Play className="size-3.5 translate-x-0.5" fill="currentColor" />
          </span>
        </span>
      </div>
      <div className="min-w-0 flex-1 py-0.5">
        <p className="line-clamp-2 text-sm font-medium leading-snug tracking-tight">
          {video.title}
        </p>
        <p className="mt-1 truncate text-xs text-muted-foreground">
          {video.channelName}
        </p>
        <p className="text-xs text-muted-foreground">{meta.join(" · ")}</p>
      </div>
    </Link>
  );
}

"use client";

import { useCallback, useRef } from "react";
import { ListVideo } from "lucide-react";
import { VideoPlayer } from "@/components/video-player";
import { formatTimestamp, type Chapter } from "@/lib/chapters";

type CaptionTrack = { src: string; language: string; label: string };

export function WatchPlayer({
  src,
  poster,
  videoId,
  trackProgress,
  initialPositionSeconds,
  captions,
  chapters,
}: {
  src: string;
  poster?: string | null;
  videoId: string;
  trackProgress: boolean;
  initialPositionSeconds: number;
  captions: CaptionTrack[];
  chapters: Chapter[];
}) {
  const seekRef = useRef<((seconds: number) => void) | null>(null);
  const registerSeek = useCallback((seek: (seconds: number) => void) => {
    seekRef.current = seek;
  }, []);

  return (
    <div>
      <VideoPlayer
        src={src}
        poster={poster}
        videoId={videoId}
        trackProgress={trackProgress}
        initialPositionSeconds={initialPositionSeconds}
        captions={captions}
        onSeekReady={registerSeek}
      />

      {chapters.length > 0 ? (
        <div className="mt-3 rounded-xl border bg-card">
          <div className="flex items-center gap-2 border-b px-4 py-2.5">
            <ListVideo className="size-4 text-muted-foreground" />
            <p className="text-sm font-semibold tracking-tight">
              Chapters
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                {chapters.length}
              </span>
            </p>
          </div>
          <ol className="max-h-64 overflow-y-auto p-1.5">
            {chapters.map((chapter) => (
              <li key={`${chapter.startSeconds}-${chapter.title}`}>
                <button
                  type="button"
                  onClick={() => seekRef.current?.(chapter.startSeconds)}
                  className="flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent"
                >
                  <span className="w-12 shrink-0 font-mono text-xs tabular-nums text-primary">
                    {formatTimestamp(chapter.startSeconds)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{chapter.title}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

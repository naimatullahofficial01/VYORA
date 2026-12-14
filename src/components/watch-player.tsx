"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ListVideo, Play, X } from "lucide-react";
import { VideoPlayer } from "@/components/video-player";
import { formatTimestamp, type Chapter } from "@/lib/chapters";

type CaptionTrack = { src: string; language: string; label: string };

type NextVideo = {
  id: string;
  title: string;
  thumbnailUrl: string | null;
  channelName: string;
  href: string;
};

const AUTOPLAY_SECONDS = 6;

export function WatchPlayer({
  src,
  poster,
  videoId,
  trackProgress,
  initialPositionSeconds,
  captions,
  chapters,
  nextVideo,
  ambient = true,
}: {
  src: string;
  poster?: string | null;
  videoId: string;
  trackProgress: boolean;
  initialPositionSeconds: number;
  captions: CaptionTrack[];
  chapters: Chapter[];
  nextVideo?: NextVideo | null;
  ambient?: boolean;
}) {
  const router = useRouter();
  const seekRef = useRef<((seconds: number) => void) | null>(null);
  const registerSeek = useCallback((seek: (seconds: number) => void) => {
    seekRef.current = seek;
  }, []);

  const [ended, setEnded] = useState(false);
  const [countdown, setCountdown] = useState(AUTOPLAY_SECONDS);
  const [autoplayDismissed, setAutoplayDismissed] = useState(false);

  useEffect(() => {
    if (!ended || !nextVideo || autoplayDismissed) return;
    if (countdown <= 0) {
      router.push(nextVideo.href);
      return;
    }
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [ended, nextVideo, autoplayDismissed, countdown, router]);

  return (
    <div>
      <div className="relative">
        {ambient && poster ? (
          <div
            aria-hidden
            className="pointer-events-none absolute -inset-6 -z-10 overflow-hidden rounded-[2rem] opacity-60 blur-3xl saturate-150"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={poster}
              alt=""
              className="size-full scale-110 object-cover"
            />
          </div>
        ) : null}
        <div className="relative overflow-hidden rounded-xl border bg-black">
        <VideoPlayer
          src={src}
          poster={poster}
          videoId={videoId}
          trackProgress={trackProgress}
          initialPositionSeconds={initialPositionSeconds}
          captions={captions}
          chapters={chapters}
          onSeekReady={registerSeek}
          onEnded={() => {
            setEnded(true);
            setCountdown(AUTOPLAY_SECONDS);
          }}
        />

        {ended && nextVideo ? (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-black/80 p-6 text-center backdrop-blur-sm">
            <p className="text-xs font-semibold uppercase tracking-widest text-white/60">
              Up next
            </p>
            <Link
              href={nextVideo.href}
              className="flex w-full max-w-md items-center gap-3 rounded-xl bg-white/5 p-2 text-left transition-colors hover:bg-white/10"
            >
              <div className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-lg bg-black/40">
                {nextVideo.thumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={nextVideo.thumbnailUrl}
                    alt={nextVideo.title}
                    className="size-full object-cover"
                  />
                ) : (
                  <div className="brand-gradient size-full opacity-80" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm font-semibold text-white">
                  {nextVideo.title}
                </p>
                <p className="mt-1 truncate text-xs text-white/60">
                  {nextVideo.channelName}
                </p>
              </div>
            </Link>
            <div className="flex items-center gap-2">
              <Link
                href={nextVideo.href}
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black transition-opacity hover:opacity-90"
              >
                <Play className="size-4" fill="currentColor" />
                Play now
              </Link>
              {!autoplayDismissed ? (
                <button
                  type="button"
                  onClick={() => setAutoplayDismissed(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/25 px-4 py-2 text-sm font-medium text-white/80 transition-colors hover:bg-white/10"
                >
                  <X className="size-4" />
                  Cancel{countdown > 0 ? ` (${countdown})` : ""}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
        </div>
      </div>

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

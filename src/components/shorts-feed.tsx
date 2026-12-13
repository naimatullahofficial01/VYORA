"use client";

import Hls from "hls.js";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Volume2, VolumeX } from "lucide-react";

export type ShortItem = {
  id: string;
  title: string;
  description: string;
  playbackUrl: string | null;
  thumbnailUrl: string | null;
  channelName: string;
  channelHandle: string;
};

function ShortVideo({
  short,
  active,
  muted,
  onToggleMute,
}: {
  short: ShortItem;
  active: boolean;
  muted: boolean;
  onToggleMute: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !short.playbackUrl) return;

    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = short.playbackUrl;
    } else if (Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true });
      hlsRef.current = hls;
      hls.loadSource(short.playbackUrl);
      hls.attachMedia(video);
    }

    return () => {
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [short.playbackUrl]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (active) {
      void video.play().catch(() => undefined);
    } else {
      video.pause();
      video.currentTime = 0;
    }
  }, [active]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  return (
    <section className="relative flex h-full w-full snap-start items-center justify-center">
      <div className="relative h-full w-full max-w-[420px] overflow-hidden bg-black">
        <video
          ref={videoRef}
          playsInline
          loop
          muted={muted}
          poster={short.thumbnailUrl ?? undefined}
          className="size-full object-cover"
          onClick={() => {
            const video = videoRef.current;
            if (!video) return;
            if (video.paused) void video.play().catch(() => undefined);
            else video.pause();
          }}
        />

        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-4 pb-8 text-white">
          <Link
            href={`/channel/${short.channelHandle}`}
            className="pointer-events-auto text-sm font-semibold hover:underline"
          >
            @{short.channelHandle}
          </Link>
          <p className="mt-1 line-clamp-2 text-sm">{short.title}</p>
          {short.description ? (
            <p className="mt-1 line-clamp-2 text-xs text-white/70">
              {short.description}
            </p>
          ) : null}
          <Link
            href={`/watch/${short.id}`}
            className="pointer-events-auto mt-2 inline-block text-xs font-medium text-brand-cyan hover:underline"
          >
            Watch full video
          </Link>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? "Unmute" : "Mute"}
          className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full bg-black/50 text-white"
        >
          {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
        </button>
      </div>
    </section>
  );
}

export function ShortsFeed({
  shorts,
  startIndex = 0,
}: {
  shorts: ShortItem[];
  startIndex?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const initialIndex = Math.max(0, Math.min(shorts.length - 1, startIndex));
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [muted, setMuted] = useState(true);

  const scrollTo = useCallback((index: number) => {
    const container = containerRef.current;
    if (!container) return;
    const clamped = Math.max(0, Math.min(shorts.length - 1, index));
    container.scrollTo({ top: clamped * container.clientHeight, behavior: "smooth" });
  }, [shorts.length]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const onScroll = () => {
      const index = Math.round(container.scrollTop / container.clientHeight);
      setActiveIndex(index);
    };
    container.addEventListener("scroll", onScroll, { passive: true });
    return () => container.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || initialIndex === 0) return;
    container.scrollTop = initialIndex * container.clientHeight;
  }, [initialIndex]);

  return (
    <div className="relative h-[calc(100dvh-3.5rem-4rem)] w-full bg-black lg:h-[calc(100dvh-3.5rem)]">
      <div
        ref={containerRef}
        className="h-full w-full snap-y snap-mandatory overflow-y-auto"
        style={{ scrollSnapType: "y mandatory" }}
      >
        {shorts.map((short, index) => (
          <ShortVideo
            key={short.id}
            short={short}
            active={index === activeIndex}
            muted={muted}
            onToggleMute={() => setMuted((value) => !value)}
          />
        ))}
      </div>

      <div className="absolute right-3 top-1/2 flex -translate-y-1/2 flex-col gap-2">
        <button
          type="button"
          onClick={() => scrollTo(activeIndex - 1)}
          aria-label="Previous short"
          className="flex size-9 items-center justify-center rounded-full bg-black/50 text-white disabled:opacity-40"
          disabled={activeIndex === 0}
        >
          <ChevronUp className="size-5" />
        </button>
        <button
          type="button"
          onClick={() => scrollTo(activeIndex + 1)}
          aria-label="Next short"
          className="flex size-9 items-center justify-center rounded-full bg-black/50 text-white disabled:opacity-40"
          disabled={activeIndex >= shorts.length - 1}
        >
          <ChevronDown className="size-5" />
        </button>
      </div>
    </div>
  );
}
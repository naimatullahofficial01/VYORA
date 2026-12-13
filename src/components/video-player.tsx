"use client";

import Hls from "hls.js";
import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";

export function VideoPlayer({
  src,
  poster,
  trackProgress = false,
  videoId,
  initialPositionSeconds = 0,
  onDuration,
  captions = [],
}: {
  src: string;
  poster?: string | null;
  trackProgress?: boolean;
  videoId?: string;
  initialPositionSeconds?: number;
  onDuration?: (seconds: number) => void;
  captions?: { src: string; language: string; label: string }[];
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const restored = useRef(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    setReady(false);
    setError(null);
    restored.current = false;

    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = src;
      return;
    }

    if (!Hls.isSupported()) {
      setError("This browser cannot play adaptive streams.");
      return;
    }

    const hls = new Hls({ enableWorker: true });
    hls.loadSource(src);
    hls.attachMedia(video);
    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (data.fatal) {
        setError("The stream could not be loaded.");
        hls.destroy();
      }
    });

    return () => hls.destroy();
  }, [src]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !trackProgress || !videoId) return;

    let lastSent = 0;

    const send = (completed: boolean) => {
      const position = Math.floor(video.currentTime);
      if (!completed && position === lastSent) return;
      lastSent = position;
      void fetch(`/api/videos/${videoId}/history`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          positionSeconds: position,
          completed,
        }),
        keepalive: true,
      }).catch(() => undefined);
    };

    const onTimeUpdate = () => {
      if (Math.floor(video.currentTime) % 10 === 0) send(false);
    };
    const onPause = () => send(false);
    const onEnded = () => send(true);

    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("pause", onPause);
    video.addEventListener("ended", onEnded);

    return () => {
      video.removeEventListener("timeupdate", onTimeUpdate);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("ended", onEnded);
      send(false);
    };
  }, [trackProgress, src, videoId]);

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
      <video
        ref={videoRef}
        controls
        playsInline
        poster={poster ?? undefined}
        className="size-full"
        onLoadedMetadata={(event) => {
          const duration = event.currentTarget.duration;
          if (Number.isFinite(duration)) onDuration?.(Math.floor(duration));
          if (!restored.current && initialPositionSeconds > 0) {
            restored.current = true;
            event.currentTarget.currentTime = initialPositionSeconds;
          }
        }}
        onCanPlay={() => setReady(true)}
      >
        {captions.map((caption, index) => (
          <track
            key={caption.language}
            kind="subtitles"
            src={caption.src}
            srcLang={caption.language}
            label={caption.label}
            default={index === 0}
          />
        ))}
      </video>
      {!ready ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <Spinner className="text-white" />
        </div>
      ) : null}
      {error ? (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 text-sm text-destructive">
          {error}
        </div>
      ) : null}
    </div>
  );
}

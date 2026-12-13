"use client";

import Hls from "hls.js";
import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";

export function VideoPlayer({ src, poster }: { src: string; poster?: string | null }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    setReady(false);
    setError(null);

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

  if (error) {
    return (
      <div className="flex aspect-video w-full items-center justify-center bg-muted text-sm text-destructive">
        {error}
      </div>
    );
  }

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
      <video
        ref={videoRef}
        controls
        playsInline
        poster={poster ?? undefined}
        className="size-full"
        onCanPlay={() => setReady(true)}
      />
      {!ready ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <Spinner className="text-white" />
        </div>
      ) : null}
    </div>
  );
}

"use client";

import Hls from "hls.js";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Check,
  Link2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Settings,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Spinner } from "@/components/ui/spinner";

type CaptionTrack = { src: string; language: string; label: string };

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(secs)}`;
  return `${minutes}:${pad(secs)}`;
}

export function VideoPlayer({
  src,
  poster,
  trackProgress = false,
  videoId,
  initialPositionSeconds = 0,
  onDuration,
  captions = [],
  onSeekReady,
  onEnded,
  chapters = [],
}: {
  src: string;
  poster?: string | null;
  trackProgress?: boolean;
  videoId?: string;
  initialPositionSeconds?: number;
  onDuration?: (seconds: number) => void;
  captions?: CaptionTrack[];
  onSeekReady?: (seek: (seconds: number) => void) => void;
  onEnded?: () => void;
  chapters?: { startSeconds: number }[];
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const restored = useRef(false);
  const hideTimer = useRef<number | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [levels, setLevels] = useState<{ index: number; label: string }[]>([]);
  const [activeLevel, setActiveLevel] = useState(-1);
  const [activeCaption, setActiveCaption] = useState(-1);
  const [copiedAt, setCopiedAt] = useState(false);

  const hasCaptions = captions.length > 0;

  // Attach the media source (HLS or native HLS on Safari).
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    setReady(false);
    setError(null);
    restored.current = false;
    setLevels([]);
    setActiveLevel(-1);

    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = src;
      return;
    }

    if (!Hls.isSupported()) {
      setError("This browser cannot play adaptive streams.");
      return;
    }

    const hls = new Hls({ enableWorker: true });
    hlsRef.current = hls;
    hls.loadSource(src);
    hls.attachMedia(video);

    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      const discovered = hls.levels
        .map((level, index) => ({
          index,
          height: level.height ?? 0,
          label: level.height ? `${level.height}p` : `${Math.round((level.bitrate ?? 0) / 1000)}k`,
        }))
        .sort((a, b) => b.height - a.height)
        .map(({ index, label }) => ({ index, label }));
      setLevels(discovered);
    });

    hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
      setActiveLevel(data.level);
    });

    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (data.fatal) {
        setError("The stream could not be loaded.");
        hls.destroy();
        hlsRef.current = null;
      }
    });

    return () => {
      hls.destroy();
      hlsRef.current = null;
    };
  }, [src]);

  // Report watch progress to the history API.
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
        body: JSON.stringify({ positionSeconds: position, completed }),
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

  const revealControls = useCallback(() => {
    setShowControls(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      const video = videoRef.current;
      if (video && !video.paused) setShowControls(false);
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    };
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  }, []);

  const seekBy = useCallback((delta: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.min(
      Math.max(0, video.currentTime + delta),
      video.duration || 0,
    );
    revealControls();
  }, [revealControls]);

  const seekTo = useCallback((seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, seconds);
    revealControls();
  }, [revealControls]);

  useEffect(() => {
    onSeekReady?.(seekTo);
  }, [onSeekReady, seekTo]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  }, []);

  const changeVolume = useCallback((value: number) => {
    const video = videoRef.current;
    if (!video) return;
    const next = Math.min(1, Math.max(0, value));
    video.volume = next;
    video.muted = next === 0;
    setVolume(next);
    setMuted(next === 0);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void container.requestFullscreen().catch(() => undefined);
    }
  }, []);

  const copyTimestamp = useCallback(async () => {
    if (!videoId) return;
    const seconds = Math.max(0, Math.floor(videoRef.current?.currentTime ?? 0));
    const url = `${window.location.origin}/watch/${videoId}?t=${seconds}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedAt(true);
      window.setTimeout(() => setCopiedAt(false), 1800);
    } catch {
      // Clipboard can be blocked; fail silently.
    }
  }, [videoId]);

  const togglePip = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await video.requestPictureInPicture();
      }
    } catch {
      // Picture-in-picture can be blocked by the browser; fail silently.
    }
  }, []);

  const changeSpeed = useCallback((value: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = value;
    setSpeed(value);
    try {
      window.localStorage.setItem("vyora:playback-rate", String(value));
    } catch {
      // ignore storage failures
    }
  }, []);

  const changeLevel = useCallback((index: number) => {
    const hls = hlsRef.current;
    if (!hls) return;
    hls.currentLevel = index;
    setActiveLevel(index);
  }, []);

  // Restore the viewer's saved playback speed on the first load.
  useEffect(() => {
    try {
      const stored = Number(window.localStorage.getItem("vyora:playback-rate"));
      if (stored && stored > 0 && stored <= 2) {
        const video = videoRef.current;
        if (video) video.playbackRate = stored;
        setSpeed(stored);
      }
    } catch {
      // ignore storage failures
    }
  }, []);

  const changeCaption = useCallback((index: number) => {
    const video = videoRef.current;
    if (!video) return;
    const tracks = video.textTracks;
    for (let i = 0; i < tracks.length; i += 1) {
      tracks[i].mode = i === index ? "showing" : "hidden";
    }
    setActiveCaption(index);
  }, []);

  useEffect(() => {
    const onFullscreenChange = () =>
      setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  // Keyboard shortcuts, scoped to the player while it holds focus.
  const onKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
      switch (event.key) {
        case " ":
        case "k":
        case "K":
          event.preventDefault();
          togglePlay();
          break;
        case "ArrowRight":
          event.preventDefault();
          seekBy(5);
          break;
        case "ArrowLeft":
          event.preventDefault();
          seekBy(-5);
          break;
        case "l":
        case "L":
          event.preventDefault();
          seekBy(10);
          break;
        case "j":
        case "J":
          event.preventDefault();
          seekBy(-10);
          break;
        case "ArrowUp":
          event.preventDefault();
          changeVolume(volume + 0.1);
          break;
        case "ArrowDown":
          event.preventDefault();
          changeVolume(volume - 0.1);
          break;
        case "m":
        case "M":
          toggleMute();
          break;
        case "f":
        case "F":
          toggleFullscreen();
          break;
        case "c":
        case "C":
          if (hasCaptions) {
            event.preventDefault();
            changeCaption(activeCaption === -1 ? 0 : -1);
          } else {
            return;
          }
          break;
        default: {
          if (/^[0-9]$/.test(event.key)) {
            const video = videoRef.current;
            if (video && Number.isFinite(video.duration)) {
              event.preventDefault();
              seekTo((Number(event.key) / 10) * video.duration);
              break;
            }
          }
          return;
        }
      }
      revealControls();
    },
    [
      activeCaption,
      changeCaption,
      changeVolume,
      hasCaptions,
      revealControls,
      seekBy,
      seekTo,
      toggleFullscreen,
      toggleMute,
      togglePlay,
      volume,
    ],
  );

  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;
  const bufferedPercent = duration > 0 ? (buffered / duration) * 100 : 0;

  const qualityOptions = useMemo(
    () => [{ index: -1, label: "Auto" }, ...levels],
    [levels],
  );

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onMouseMove={revealControls}
      onMouseLeave={() => playing && setShowControls(false)}
      className="group relative aspect-video w-full overflow-hidden rounded-lg bg-black outline-none"
      aria-label="Video player"
    >
      <video
        ref={videoRef}
        playsInline
        poster={poster ?? undefined}
        className="size-full"
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onPlay={() => {
          setPlaying(true);
          revealControls();
        }}
        onPause={() => {
          setPlaying(false);
          setShowControls(true);
        }}
        onVolumeChange={(event) => {
          setMuted(event.currentTarget.muted);
          setVolume(event.currentTarget.volume);
        }}
        onTimeUpdate={(event) => {
          const video = event.currentTarget;
          setCurrentTime(video.currentTime);
          if (video.buffered.length > 0) {
            setBuffered(video.buffered.end(video.buffered.length - 1));
          }
        }}
        onLoadedMetadata={(event) => {
          const value = event.currentTarget.duration;
          if (Number.isFinite(value)) {
            setDuration(value);
            onDuration?.(Math.floor(value));
          }
          if (!restored.current && initialPositionSeconds > 0) {
            restored.current = true;
            event.currentTarget.currentTime = initialPositionSeconds;
          }
          if (speed !== 1) event.currentTarget.playbackRate = speed;
        }}
        onCanPlay={() => setReady(true)}
        onEnded={() => {
          setPlaying(false);
          onEnded?.();
        }}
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
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 p-6 text-center text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {ready && !playing && !error ? (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="Play"
          className="absolute inset-0 flex items-center justify-center"
        >
          <span className="flex size-16 items-center justify-center rounded-full bg-black/60 text-white transition-transform hover:scale-105">
            <Play className="ml-1 size-7" fill="currentColor" />
          </span>
        </button>
      ) : null}

      <div
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-3 pb-2 pt-8 transition-opacity ${
          showControls || !playing ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="relative mb-2 h-1 w-full rounded-full bg-white/25">
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-white/40"
            style={{ width: `${bufferedPercent}%` }}
          />
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-brand-cyan"
            style={{ width: `${progressPercent}%` }}
          />
          {duration > 0
            ? chapters.map((chapter) => {
                const left = (chapter.startSeconds / duration) * 100;
                if (left <= 0 || left >= 100) return null;
                return (
                  <span
                    key={chapter.startSeconds}
                    aria-hidden
                    className="pointer-events-none absolute top-1/2 h-2 w-0.5 -translate-y-1/2 rounded-full bg-white/70"
                    style={{ left: `${left}%` }}
                  />
                );
              })
            : null}
          <input
            type="range"
            min={0}
            max={duration || 0}
            step="any"
            value={currentTime}
            onChange={(event) => {
              const video = videoRef.current;
              if (!video) return;
              const next = Number(event.target.value);
              video.currentTime = next;
              setCurrentTime(next);
            }}
            aria-label="Seek"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>

        <div className="flex items-center gap-2 text-white">
          <button type="button" onClick={togglePlay} aria-label={playing ? "Pause" : "Play"}>
            {playing ? <Pause className="size-5" /> : <Play className="size-5" />}
          </button>

          <div className="group/vol flex items-center gap-1">
            <button type="button" onClick={toggleMute} aria-label={muted ? "Unmute" : "Mute"}>
              {muted || volume === 0 ? (
                <VolumeX className="size-5" />
              ) : (
                <Volume2 className="size-5" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(event) => changeVolume(Number(event.target.value))}
              aria-label="Volume"
              className="h-1 w-16 cursor-pointer accent-white"
            />
          </div>

          <span className="text-xs tabular-nums text-white/90">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>

          <div className="ml-auto flex items-center gap-2">
            {qualityOptions.length > 1 || hasCaptions || SPEEDS.length > 0 ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setSettingsOpen((open) => !open)}
                  aria-label="Settings"
                  aria-expanded={settingsOpen}
                >
                  <Settings className="size-5" />
                </button>
                {settingsOpen ? (
                  <div className="absolute bottom-8 right-0 w-44 rounded-md bg-black/90 p-2 text-xs text-white shadow-lg">
                    <p className="px-1 pb-1 text-[11px] uppercase tracking-wide text-white/50">
                      Speed
                    </p>
                    <div className="mb-2 flex flex-wrap gap-1">
                      {SPEEDS.map((option) => (
                        <button
                          key={option}
                          type="button"
                          onClick={() => changeSpeed(option)}
                          className={`rounded px-1.5 py-0.5 ${
                            speed === option ? "bg-white text-black" : "hover:bg-white/20"
                          }`}
                        >
                          {option}x
                        </button>
                      ))}
                    </div>

                    {qualityOptions.length > 1 ? (
                      <>
                        <p className="px-1 pb-1 text-[11px] uppercase tracking-wide text-white/50">
                          Quality
                        </p>
                        <div className="mb-2 flex flex-wrap gap-1">
                          {qualityOptions.map((option) => (
                            <button
                              key={option.index}
                              type="button"
                              onClick={() => changeLevel(option.index)}
                              className={`rounded px-1.5 py-0.5 ${
                                activeLevel === option.index
                                  ? "bg-white text-black"
                                  : "hover:bg-white/20"
                              }`}
                            >
                              {option.label}
                            </button>
                          ))}
                        </div>
                      </>
                    ) : null}

                    {hasCaptions ? (
                      <>
                        <p className="px-1 pb-1 text-[11px] uppercase tracking-wide text-white/50">
                          Captions
                        </p>
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => changeCaption(-1)}
                            className={`rounded px-1.5 py-0.5 ${
                              activeCaption === -1 ? "bg-white text-black" : "hover:bg-white/20"
                            }`}
                          >
                            Off
                          </button>
                          {captions.map((caption, index) => (
                            <button
                              key={caption.language}
                              type="button"
                              onClick={() => changeCaption(index)}
                              className={`rounded px-1.5 py-0.5 ${
                                activeCaption === index
                                  ? "bg-white text-black"
                                  : "hover:bg-white/20"
                              }`}
                            >
                              {caption.label}
                            </button>
                          ))}
                        </div>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            {videoId ? (
              <button
                type="button"
                onClick={copyTimestamp}
                aria-label="Copy link at current time"
                title="Copy link at current time"
              >
                {copiedAt ? <Check className="size-5" /> : <Link2 className="size-5" />}
              </button>
            ) : null}

            <button type="button" onClick={togglePip} aria-label="Picture in picture">
              <PictureInPicture2 className="size-5" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
            >
              {fullscreen ? (
                <Minimize className="size-5" />
              ) : (
                <Maximize className="size-5" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
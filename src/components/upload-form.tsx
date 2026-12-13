"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { FileVideo, Loader2, UploadCloud, X } from "lucide-react";
import { CATEGORIES } from "@/lib/categories";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type UploadState = "idle" | "uploading" | "processing" | "done" | "error";

const MAX_SIZE_BYTES = 2 * 1024 * 1024 * 1024;

function formatBytes(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border bg-card p-5">
      <div className="mb-4">
        <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
        {description ? (
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        ) : null}
      </div>
      <div className="grid gap-5">{children}</div>
    </section>
  );
}

export function UploadForm() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string>("technology");
  const [tags, setTags] = useState("");
  const [format, setFormat] = useState("long");
  const [visibility, setVisibility] = useState("private");
  const [state, setState] = useState<UploadState>("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const busy = state === "uploading" || state === "processing";

  function acceptFile(next: File | null) {
    setError(null);
    if (!next) {
      setFile(null);
      return;
    }
    if (!next.type.startsWith("video/")) {
      setError("Choose a video file such as MP4, WebM or MOV.");
      return;
    }
    if (next.size > MAX_SIZE_BYTES) {
      setError("Files must be 2 GB or smaller.");
      return;
    }
    setFile(next);
    if (!title) {
      setTitle(next.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
    }
  }

  function onFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    acceptFile(event.target.files?.[0] ?? null);
  }

  function onDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    acceptFile(event.dataTransfer.files?.[0] ?? null);
  }

  function clearFile() {
    setFile(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!file) {
      setError("Choose a video file to upload.");
      return;
    }
    if (!title.trim()) {
      setError("Give your video a title.");
      return;
    }

    setState("uploading");
    setProgress(0);
    setError(null);

    try {
      const createResponse = await fetch("/api/videos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          fileName: file.name,
          contentType: file.type,
          sizeBytes: file.size,
          visibility,
          category,
          format,
          tags: tags
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean),
        }),
      });

      const created = (await createResponse.json()) as {
        error?: string;
        videoId?: string;
        provider?: "local" | "cloudflare_stream";
        upload?: { uploadUrl: string; method: string; headers?: Record<string, string> };
      };

      if (!createResponse.ok || !created.upload || !created.videoId) {
        throw new Error(created.error ?? "Could not start the upload.");
      }

      if (created.provider === "cloudflare_stream") {
        await uploadWithTus(created.upload.uploadUrl, file, setProgress);
      } else {
        await uploadFile(created.upload.uploadUrl, created.upload.method, file, created.upload.headers, setProgress);
      }

      setState("processing");
      setProgress(100);

      if (created.provider === "local") {
        const processResponse = await fetch(`/api/videos/${created.videoId}/process`, {
          method: "POST",
        });
        if (!processResponse.ok) {
          const payload = (await processResponse.json()) as { error?: string };
          throw new Error(payload.error ?? "We could not process this video.");
        }
      }

      await waitForReady(created.videoId);

      setState("done");
      toast.success("Video is ready");
      router.push(`/watch/${created.videoId}`);
      router.refresh();
    } catch (uploadError) {
      const message =
        uploadError instanceof Error ? uploadError.message : "The upload failed.";
      setError(message);
      setState("error");
      toast.error(message);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-5">
      <Section
        title="Video file"
        description="Drag a file in, or browse. We transcode it for every connection."
      >
        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            "rounded-lg border-2 border-dashed p-6 text-center transition-colors",
            dragging
              ? "border-primary bg-primary/5"
              : file
                ? "border-primary/40 bg-primary/5"
                : "border-border",
            busy && "opacity-60",
          )}
        >
          <input
            ref={fileInputRef}
            id="video-file"
            type="file"
            accept="video/*"
            onChange={onFileChange}
            disabled={busy}
            className="sr-only"
          />
          {file ? (
            <div className="flex items-center gap-3 text-left">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FileVideo className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="text-xs text-muted-foreground">
                  {formatBytes(file.size)}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                aria-label="Remove selected file"
                disabled={busy}
                onClick={clearFile}
              >
                <X className="size-4" />
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <span className="flex size-11 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
                <UploadCloud className="size-5" />
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
                className="text-sm font-medium text-primary hover:underline disabled:pointer-events-none"
              >
                Choose a video
              </button>
              <p className="text-xs text-muted-foreground">
                or drop it here · MP4, WebM or MOV up to 2 GB
              </p>
            </div>
          )}
        </div>
      </Section>

      <Section title="Details" description="Help people find and understand your video.">
        <Field>
          <FieldLabel htmlFor="video-title">Title</FieldLabel>
          <Input
            id="video-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="How we built our first video pipeline"
            maxLength={120}
            disabled={busy}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="video-description">Description</FieldLabel>
          <Textarea
            id="video-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What is this video about?"
            rows={4}
            maxLength={5000}
            disabled={busy}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="video-category">Category</FieldLabel>
          <Select value={category} onValueChange={setCategory} disabled={busy}>
            <SelectTrigger id="video-category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CATEGORIES.map((option) => (
                <SelectItem key={option.slug} value={option.slug}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field>
          <FieldLabel htmlFor="video-tags">Tags</FieldLabel>
          <Input
            id="video-tags"
            value={tags}
            onChange={(event) => setTags(event.target.value)}
            placeholder="streaming, nextjs, tutorial"
            maxLength={300}
            disabled={busy}
          />
          <FieldDescription>
            Comma-separated. Tags help people discover your video.
          </FieldDescription>
        </Field>
      </Section>

      <Section
        title="Publishing"
        description="New videos stay private until you choose otherwise."
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="video-visibility">Visibility</FieldLabel>
            <Select
              value={visibility}
              onValueChange={setVisibility}
              disabled={busy}
            >
              <SelectTrigger id="video-visibility">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="private">Private</SelectItem>
                <SelectItem value="unlisted">Unlisted</SelectItem>
                <SelectItem value="public">Public</SelectItem>
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel htmlFor="video-format">Format</FieldLabel>
            <Select value={format} onValueChange={setFormat} disabled={busy}>
              <SelectTrigger id="video-format">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="long">Long-form video</SelectItem>
                <SelectItem value="short">Short (vertical)</SelectItem>
              </SelectContent>
            </Select>
            <FieldDescription>
              Shorts appear in the vertical Shorts feed.
            </FieldDescription>
          </Field>
        </div>
      </Section>

      {busy ? (
        <div className="grid gap-2 rounded-xl border bg-card p-4">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Loader2 className="size-4 animate-spin text-primary" />
            {state === "uploading"
              ? `Uploading… ${progress}%`
              : "Transcoding into adaptive streams…"}
          </div>
          <Progress value={progress} />
          <p className="text-xs text-muted-foreground">
            {state === "uploading"
              ? "Keep this tab open until the upload finishes."
              : "This usually takes a few moments. You can leave this page open."}
          </p>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={busy} className="gap-2">
          {busy ? <Loader2 className="size-4 animate-spin" /> : null}
          {busy ? "Working…" : "Upload video"}
        </Button>
        <p className="text-xs text-muted-foreground">
          You can edit details and publish any time from your library.
        </p>
      </div>
    </form>
  );
}

function uploadFile(
  url: string,
  method: string,
  file: File,
  headers: Record<string, string> | undefined,
  onProgress: (value: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    for (const [key, value] of Object.entries(headers ?? {})) {
      xhr.setRequestHeader(key, value);
    }
    if (url.startsWith("/api/")) {
      xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    }
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error("The upload was rejected by the server."));
      }
    };
    xhr.onerror = () => reject(new Error("The upload failed. Check your connection."));
    xhr.send(file);
  });
}

function uploadWithTus(
  uploadUrl: string,
  file: File,
  onProgress: (value: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    void import("tus-js-client").then(({ Upload }) => {
      const upload = new Upload(file, {
        endpoint: uploadUrl,
        retryDelays: [0, 1000, 3000, 5000],
        metadata: {
          filename: file.name,
          filetype: file.type || "application/octet-stream",
        },
        onError(error) {
          reject(new Error(error.message || "The upload was rejected."));
        },
        onProgress(bytesUploaded, bytesTotal) {
          onProgress(Math.round((bytesUploaded / bytesTotal) * 100));
        },
        onSuccess() {
          resolve();
        },
      });
      upload.start();
    }, reject);
  });
}

async function waitForReady(videoId: string) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const response = await fetch(`/api/videos/${videoId}`);
    if (response.ok) {
      const payload = (await response.json()) as { video?: { status: string } };
      const status = payload.video?.status;
      if (status === "ready") return;
      if (status === "failed") {
        throw new Error("Transcoding failed. Try a different file format.");
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error("The video took too long to process. Check your library.");
}

"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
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

type UploadState = "idle" | "uploading" | "processing" | "done" | "error";

const MAX_SIZE_BYTES = 2 * 1024 * 1024 * 1024;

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

  const busy = state === "uploading" || state === "processing";

  function onFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0] ?? null;
    setError(null);
    if (!next) {
      setFile(null);
      return;
    }
    if (!next.type.startsWith("video/")) {
      setError("Choose a video file.");
      setFile(null);
      return;
    }
    if (next.size > MAX_SIZE_BYTES) {
      setError("Files must be 2 GB or smaller.");
      setFile(null);
      return;
    }
    setFile(next);
    if (!title) {
      setTitle(next.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
    }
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
    <form onSubmit={onSubmit} className="grid gap-6">
      <Field>
        <FieldLabel htmlFor="video-file">Video file</FieldLabel>
        <Input
          id="video-file"
          type="file"
          accept="video/*"
          ref={fileInputRef}
          onChange={onFileChange}
          disabled={busy}
        />
        <FieldDescription>
          MP4, WebM or MOV up to 2 GB. We make an adaptive stream for every
          upload.
        </FieldDescription>
      </Field>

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

      <Field>
        <FieldLabel htmlFor="video-category">Category</FieldLabel>        <Select value={category} onValueChange={setCategory} disabled={busy}>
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

      {busy ? (
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">
            {state === "uploading"
              ? "Uploading your file…"
              : "Transcoding into adaptive streams…"}
          </p>
          <Progress value={progress} />
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div>
        <Button type="submit" disabled={busy}>
          {busy ? "Working…" : "Upload video"}
        </Button>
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

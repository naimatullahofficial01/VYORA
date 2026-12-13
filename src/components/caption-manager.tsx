"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Captions, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export type CaptionRow = {
  language: string;
  label: string;
  kind: string;
};

export function CaptionManager({
  videoId,
  initialCaptions,
}: {
  videoId: string;
  initialCaptions: CaptionRow[];
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [captions, setCaptions] = useState<CaptionRow[]>(initialCaptions);
  const [language, setLanguage] = useState("");
  const [label, setLabel] = useState("");
  const [pending, setPending] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function upload(event: React.FormEvent) {
    event.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError("Choose a .vtt caption file to upload.");
      return;
    }
    if (!language.trim() || !label.trim()) {
      setError("Add a language code and a label.");
      return;
    }

    setPending(true);
    setError(null);
    try {
      const query = new URLSearchParams({
        language: language.trim(),
        label: label.trim(),
      });
      const response = await fetch(
        `/api/videos/${videoId}/captions?${query.toString()}`,
        {
          method: "PUT",
          headers: { "content-type": "text/vtt" },
          body: await file.text(),
        },
      );
      const payload = (await response.json()) as {
        caption?: CaptionRow;
        error?: string;
      };
      if (!response.ok || !payload.caption) {
        throw new Error(payload.error ?? "Could not upload the caption file.");
      }
      const saved = payload.caption;
      setCaptions((current) => {
        const rest = current.filter((item) => item.language !== saved.language);
        return [...rest, saved].sort((a, b) =>
          a.language.localeCompare(b.language),
        );
      });
      setLanguage("");
      setLabel("");
      if (fileRef.current) fileRef.current.value = "";
      toast.success("Captions uploaded");
      router.refresh();
    } catch (uploadError) {
      const message =
        uploadError instanceof Error
          ? uploadError.message
          : "Could not upload the caption file.";
      setError(message);
      toast.error(message);
    } finally {
      setPending(false);
    }
  }

  async function remove(languageToRemove: string) {
    setRemoving(languageToRemove);
    try {
      const response = await fetch(
        `/api/videos/${videoId}/captions?language=${encodeURIComponent(languageToRemove)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error ?? "Could not remove the caption.");
      }
      setCaptions((current) =>
        current.filter((item) => item.language !== languageToRemove),
      );
      toast.success("Caption removed");
      router.refresh();
    } catch (removeError) {
      toast.error(
        removeError instanceof Error
          ? removeError.message
          : "Could not remove the caption.",
      );
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <form onSubmit={upload} className="grid h-fit gap-5 rounded-lg border p-4">
        <h2 className="text-sm font-semibold tracking-tight">Upload subtitles</h2>
        <Field>
          <FieldLabel htmlFor="caption-language">Language code</FieldLabel>
          <Input
            id="caption-language"
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            placeholder="en or en-US"
            maxLength={10}
            disabled={pending}
          />
          <FieldDescription>
            Use an ISO language code such as en, es or pt-BR.
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="caption-label">Label</FieldLabel>
          <Input
            id="caption-label"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="English"
            maxLength={60}
            disabled={pending}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="caption-file">WebVTT file</FieldLabel>
          <Input
            id="caption-file"
            ref={fileRef}
            type="file"
            accept=".vtt,text/vtt"
            disabled={pending}
          />
          <FieldDescription>
            Only .vtt (WebVTT) files are supported.
          </FieldDescription>
        </Field>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <Button type="submit" disabled={pending} className="w-fit gap-1.5">
          {pending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Upload className="size-4" />
          )}
          {pending ? "Uploading…" : "Upload captions"}
        </Button>
      </form>

      <div className="rounded-lg border p-4">
        <h2 className="text-sm font-semibold tracking-tight">Caption tracks</h2>
        {captions.length === 0 ? (
          <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
            <Captions className="size-4" />
            No captions yet.
          </p>
        ) : (
          <ul className="mt-3 divide-y">
            {captions.map((caption) => (
              <li
                key={caption.language}
                className="flex items-center justify-between gap-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">{caption.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {caption.language}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="capitalize">
                    {caption.kind}
                  </Badge>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${caption.label}`}
                    disabled={removing === caption.language}
                    onClick={() => remove(caption.language)}
                  >
                    {removing === caption.language ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Trash2 className="size-4" />
                    )}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

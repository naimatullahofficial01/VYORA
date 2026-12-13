"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { CATEGORIES } from "@/lib/categories";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export type EditableVideo = {
  id: string;
  title: string;
  description: string;
  visibility: string;
  category: string;
  tags: string[];
  seriesId: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
};

export type SeriesOption = { id: string; title: string };

export function VideoEditForm({
  video,
  seriesOptions = [],
}: {
  video: EditableVideo;
  seriesOptions?: SeriesOption[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState(video.title);
  const [description, setDescription] = useState(video.description);
  const [visibility, setVisibility] = useState(video.visibility);
  const [category, setCategory] = useState(video.category);
  const [tags, setTags] = useState(video.tags.join(", "));
  const [seriesId, setSeriesId] = useState(video.seriesId ?? "none");
  const [seasonNumber, setSeasonNumber] = useState(
    video.seasonNumber != null ? String(video.seasonNumber) : "",
  );
  const [episodeNumber, setEpisodeNumber] = useState(
    video.episodeNumber != null ? String(video.episodeNumber) : "",
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);

    try {
      const response = await fetch(`/api/videos/${video.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          visibility,
          category,
          tags: tags
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean),
          seriesId: seriesId === "none" ? null : seriesId,
          seasonNumber: seasonNumber === "" ? null : Number(seasonNumber),
          episodeNumber: episodeNumber === "" ? null : Number(episodeNumber),
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not save your changes.");
      }
      toast.success("Video updated");
      router.refresh();
    } catch (saveError) {
      const message =
        saveError instanceof Error ? saveError.message : "Could not save your changes.";
      setError(message);
      toast.error(message);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid max-w-xl gap-6">
      <Field>
        <FieldLabel htmlFor="edit-title">Title</FieldLabel>
        <Input
          id="edit-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={120}
          disabled={pending}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor="edit-description">Description</FieldLabel>
        <Textarea
          id="edit-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={5}
          maxLength={5000}
          disabled={pending}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor="edit-category">Category</FieldLabel>
        <Select value={category} onValueChange={setCategory} disabled={pending}>
          <SelectTrigger id="edit-category">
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
        <FieldLabel htmlFor="edit-tags">Tags</FieldLabel>
        <Input
          id="edit-tags"
          value={tags}
          onChange={(event) => setTags(event.target.value)}
          maxLength={300}
          disabled={pending}
        />
        <FieldDescription>
          Comma-separated. Tags help people discover this video.
        </FieldDescription>
      </Field>

      {seriesOptions.length > 0 ? (
        <>
          <Field>
            <FieldLabel htmlFor="edit-series">Series</FieldLabel>
            <Select value={seriesId} onValueChange={setSeriesId} disabled={pending}>
              <SelectTrigger id="edit-series">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Not part of a series</SelectItem>
                {seriesOptions.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          {seriesId !== "none" ? (
            <div className="grid grid-cols-2 gap-4">
              <Field>
                <FieldLabel htmlFor="edit-season">Season</FieldLabel>
                <Input
                  id="edit-season"
                  type="number"
                  min={0}
                  value={seasonNumber}
                  onChange={(event) => setSeasonNumber(event.target.value)}
                  disabled={pending}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="edit-episode">Episode</FieldLabel>
                <Input
                  id="edit-episode"
                  type="number"
                  min={0}
                  value={episodeNumber}
                  onChange={(event) => setEpisodeNumber(event.target.value)}
                  disabled={pending}
                />
              </Field>
            </div>
          ) : null}
        </>
      ) : null}

      <Field>
        <FieldLabel htmlFor="edit-visibility">Visibility</FieldLabel>
        <Select value={visibility} onValueChange={setVisibility} disabled={pending}>
          <SelectTrigger id="edit-visibility">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="private">Private</SelectItem>
            <SelectItem value="unlisted">Unlisted</SelectItem>
            <SelectItem value="public">Public</SelectItem>
          </SelectContent>
        </Select>
      </Field>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
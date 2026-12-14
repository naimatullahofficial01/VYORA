"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronsDown, ChevronsUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export type PlaylistEditorPlaylist = {
  id: string;
  title: string;
  description: string;
  visibility: string;
};

export type PlaylistEditorItem = {
  id: string;
  title: string;
  channelName: string;
};

export function PlaylistEditor({
  playlist,
  items,
}: {
  playlist: PlaylistEditorPlaylist;
  items: PlaylistEditorItem[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState(playlist.title);
  const [description, setDescription] = useState(playlist.description);
  const [visibility, setVisibility] = useState(playlist.visibility);
  const [pending, setPending] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dirty =
    title !== playlist.title ||
    description !== playlist.description ||
    visibility !== playlist.visibility;

  async function patch(body: Record<string, unknown>) {
    const response = await fetch(`/api/playlists/${playlist.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = (await response.json()) as { error?: string };
    if (!response.ok) {
      throw new Error(payload.error ?? "Could not update the playlist.");
    }
    return payload;
  }

  async function saveDetails(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await patch({ title, description, visibility });
      toast.success("Playlist updated");
      router.refresh();
    } catch (saveError) {
      const message =
        saveError instanceof Error ? saveError.message : "Could not update the playlist.";
      setError(message);
      toast.error(message);
    } finally {
      setPending(false);
    }
  }

  async function move(videoId: string, direction: "up" | "down") {
    setBusyId(videoId);
    try {
      await patch({ reorderVideoId: videoId, direction });
      router.refresh();
    } catch (moveError) {
      toast.error(
        moveError instanceof Error ? moveError.message : "Could not reorder the video.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function moveToEdge(videoId: string, edge: "top" | "bottom") {
    setBusyId(videoId);
    try {
      await patch({ moveToEdgeVideoId: videoId, edge });
      router.refresh();
    } catch (moveError) {
      toast.error(
        moveError instanceof Error ? moveError.message : "Could not reorder the video.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function remove(videoId: string) {
    setBusyId(videoId);
    try {
      await patch({ removeVideoId: videoId });
      toast.success("Removed from playlist");
      router.refresh();
    } catch (removeError) {
      toast.error(
        removeError instanceof Error ? removeError.message : "Could not remove the video.",
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[320px_minmax(0,1fr)]">
      <form onSubmit={saveDetails} className="grid h-fit gap-5 rounded-lg border p-4">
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
            rows={4}
            maxLength={2000}
            disabled={pending}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="edit-visibility">Visibility</FieldLabel>
          <Select
            value={visibility}
            onValueChange={setVisibility}
            disabled={pending}
          >
            <SelectTrigger id="edit-visibility">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="public">Public</SelectItem>
              <SelectItem value="unlisted">Unlisted</SelectItem>
              <SelectItem value="private">Private</SelectItem>
            </SelectContent>
          </Select>
        </Field>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <Button type="submit" disabled={pending || !dirty}>
          {pending ? "Saving…" : "Save changes"}
        </Button>
      </form>

      <div>
        {items.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
            This playlist is empty. Use the Save to playlist button on any video to
            add it here.
          </p>
        ) : (
          <ol className="divide-y rounded-lg border">
            {items.map((item, index) => (
              <li key={item.id} className="flex items-center gap-3 p-3">
                <span className="w-6 shrink-0 text-center text-sm text-muted-foreground">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/watch/${item.id}`}
                    className="line-clamp-1 text-sm font-medium hover:underline"
                  >
                    {item.title}
                  </Link>
                  <p className="text-xs text-muted-foreground">{item.channelName}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Move to top"
                    title="Move to top"
                    disabled={index === 0 || busyId === item.id}
                    onClick={() => moveToEdge(item.id, "top")}
                  >
                    <ChevronsUp className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Move up"
                    disabled={index === 0 || busyId === item.id}
                    onClick={() => move(item.id, "up")}
                  >
                    <ArrowUp className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Move down"
                    disabled={index === items.length - 1 || busyId === item.id}
                    onClick={() => move(item.id, "down")}
                  >
                    <ArrowDown className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Move to bottom"
                    title="Move to bottom"
                    disabled={index === items.length - 1 || busyId === item.id}
                    onClick={() => moveToEdge(item.id, "bottom")}
                  >
                    <ChevronsDown className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Remove"
                    disabled={busyId === item.id}
                    onClick={() => remove(item.id)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

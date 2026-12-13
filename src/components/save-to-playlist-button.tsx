"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { Check, ListPlus, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";

type PlaylistSummary = {
  id: string;
  title: string;
  containsVideo: boolean;
};

export function SaveToPlaylistButton({
  videoId,
  signedIn,
}: {
  videoId: string;
  signedIn: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [playlists, setPlaylists] = useState<PlaylistSummary[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(
        `/api/playlists?videoId=${encodeURIComponent(videoId)}`,
      );
      const payload = (await response.json()) as {
        playlists?: PlaylistSummary[];
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not load your playlists.");
      }
      setPlaylists(payload.playlists ?? []);
    } catch (loadError) {
      toast.error(
        loadError instanceof Error
          ? loadError.message
          : "Could not load your playlists.",
      );
      setPlaylists([]);
    } finally {
      setLoading(false);
    }
  }, [videoId]);

  function onOpenChange(next: boolean) {
    if (!signedIn) {
      toast.error("Sign in to save videos to playlists.");
      return;
    }
    setOpen(next);
    if (next) void load();
  }

  async function toggle(playlist: PlaylistSummary) {
    setBusyId(playlist.id);
    const adding = !playlist.containsVideo;
    try {
      const response = await fetch(`/api/playlists/${playlist.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          adding ? { addVideoId: videoId } : { removeVideoId: videoId },
        ),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not update the playlist.");
      }
      setPlaylists((current) =>
        current
          ? current.map((item) =>
              item.id === playlist.id
                ? { ...item, containsVideo: adding }
                : item,
            )
          : current,
      );
      toast.success(
        adding ? `Added to ${playlist.title}` : `Removed from ${playlist.title}`,
      );
      router.refresh();
    } catch (toggleError) {
      toast.error(
        toggleError instanceof Error
          ? toggleError.message
          : "Could not update the playlist.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function createAndAdd(event: React.FormEvent) {
    event.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    setCreating(true);
    try {
      const created = await fetch("/api/playlists", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, visibility: "private" }),
      });
      const createdPayload = (await created.json()) as {
        playlist?: { id: string; title: string };
        error?: string;
      };
      if (!created.ok || !createdPayload.playlist) {
        throw new Error(createdPayload.error ?? "Could not create the playlist.");
      }

      const added = await fetch(`/api/playlists/${createdPayload.playlist.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ addVideoId: videoId }),
      });
      if (!added.ok) {
        const addedPayload = (await added.json()) as { error?: string };
        throw new Error(addedPayload.error ?? "Could not add the video.");
      }

      setPlaylists((current) => [
        {
          id: createdPayload.playlist!.id,
          title: createdPayload.playlist!.title,
          containsVideo: true,
        },
        ...(current ?? []),
      ]);
      setNewTitle("");
      toast.success(`Added to ${createdPayload.playlist.title}`);
      router.refresh();
    } catch (createError) {
      toast.error(
        createError instanceof Error
          ? createError.message
          : "Could not create the playlist.",
      );
    } finally {
      setCreating(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="gap-1.5 rounded-full"
        >
          <ListPlus className="size-4" />
          Playlist
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <PopoverHeader>
          <PopoverTitle>Save to playlist</PopoverTitle>
          <PopoverDescription>
            Add this video to a playlist on your channel.
          </PopoverDescription>
        </PopoverHeader>

        {loading ? (
          <div className="flex items-center justify-center py-6 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : (
          <div className="max-h-64 space-y-1 overflow-y-auto">
            {playlists && playlists.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">
                You have no playlists yet. Create one below.
              </p>
            ) : null}
            {playlists?.map((playlist) => (
              <button
                key={playlist.id}
                type="button"
                onClick={() => toggle(playlist)}
                disabled={busyId === playlist.id}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent disabled:opacity-60"
              >
                <span className="line-clamp-1">{playlist.title}</span>
                {busyId === playlist.id ? (
                  <Loader2 className="size-4 shrink-0 animate-spin" />
                ) : playlist.containsVideo ? (
                  <Check className="size-4 shrink-0 text-primary" />
                ) : (
                  <Plus className="size-4 shrink-0 text-muted-foreground" />
                )}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={createAndAdd} className="flex items-center gap-2 border-t pt-3">
          <Input
            value={newTitle}
            onChange={(event) => setNewTitle(event.target.value)}
            placeholder="New playlist name"
            maxLength={120}
            disabled={creating}
            className="h-8"
          />
          <Button type="submit" size="sm" disabled={creating || !newTitle.trim()}>
            {creating ? <Loader2 className="size-4 animate-spin" /> : "Create"}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

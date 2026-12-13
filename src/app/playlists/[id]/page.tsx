import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ChevronLeft, ListVideo } from "lucide-react";
import { PlaylistEditor } from "@/components/playlist-editor";
import { VideoCard } from "@/components/video-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { auth } from "@/lib/auth";
import { getPlaylist, listPlaylistVideos } from "@/lib/queries";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const playlist = await getPlaylist(id);
  if (!playlist || playlist.visibility === "private") {
    return { title: "Playlist" };
  }
  return {
    title: playlist.title,
    description: playlist.description || undefined,
  };
}

export default async function PlaylistDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const playlist = await getPlaylist(id);
  if (!playlist) notFound();

  const session = await auth.api.getSession({ headers: await headers() });
  const isOwner = session?.user.id === playlist.channel.userId;
  if (playlist.visibility !== "public" && !isOwner) notFound();

  const items = await listPlaylistVideos(id);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <Button asChild variant="ghost" size="sm" className="mb-4 -ml-2 gap-1">
        <Link href={isOwner ? "/playlists" : `/channel/${playlist.channel.handle}`}>
          <ChevronLeft className="size-4" />
          {isOwner ? "Playlists" : playlist.channel.name}
        </Link>
      </Button>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{playlist.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="capitalize">
              {playlist.visibility}
            </Badge>
            <span className="text-sm text-muted-foreground">
              {items.length} {items.length === 1 ? "video" : "videos"}
            </span>
            <Link
              href={`/channel/${playlist.channel.handle}`}
              className="text-sm text-muted-foreground hover:underline"
            >
              {playlist.channel.name}
            </Link>
          </div>
          {playlist.description ? (
            <p className="mt-3 max-w-2xl whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
              {playlist.description}
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-8">
        {isOwner ? (
          <PlaylistEditor
            playlist={{
              id: playlist.id,
              title: playlist.title,
              description: playlist.description,
              visibility: playlist.visibility,
            }}
            items={items.map((item) => ({
              id: item.id,
              title: item.title,
              channelName: item.channelName,
            }))}
          />
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
            <ListVideo className="mb-2 size-8" />
            This playlist has no videos yet.
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((video) => (
              <VideoCard key={video.id} video={video} />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

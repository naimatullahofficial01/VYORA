import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { ListVideo, PlaySquare } from "lucide-react";
import { PlaylistCreateDialog } from "@/components/playlist-create-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { auth } from "@/lib/auth";
import { getOrCreateChannel } from "@/lib/channels";
import { listChannelPlaylists } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Playlists",
};

function formatTotal(seconds: number) {
  if (!seconds || seconds <= 0) return null;
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 1) return "Under 1 min";
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? `${hours} hr ${minutes} min` : `${hours} hr`;
}

export default async function PlaylistsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q: queryParam } = await searchParams;
  const query = (queryParam ?? "").trim().slice(0, 100);
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/sign-in?redirectTo=/playlists");
  }

  const channel = await getOrCreateChannel(session.user.id, session.user.name);
  const playlists = await listChannelPlaylists(channel.id, undefined, query);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Playlists</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Collections from @{channel.handle}.
          </p>
        </div>
        <PlaylistCreateDialog />
      </div>

      <form action="/playlists" className="mt-4 flex flex-wrap items-center gap-2">
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search playlists"
          className="h-9 w-full max-w-xs rounded-md border bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
        <button
          type="submit"
          className="h-9 rounded-md border px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          Search
        </button>
        {query ? (
          <Link
            href="/playlists"
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            Clear
          </Link>
        ) : null}
      </form>

      {query && playlists.length > 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          {playlists.length} result{playlists.length === 1 ? "" : "s"} for “{query}”
        </p>
      ) : null}

      {playlists.length === 0 ? (
        <Empty className="mt-8 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PlaySquare className="size-6" />
            </EmptyMedia>
            <EmptyTitle>{query ? "No matching playlists" : "No playlists yet"}</EmptyTitle>
            <EmptyDescription>
              {query
                ? `No playlist matches “${query}”. Try a different search.`
                : "Create a playlist to group videos and watch them in order."}
            </EmptyDescription>
          </EmptyHeader>
          {query ? (
            <EmptyContent>
              <Button asChild size="sm" variant="outline">
                <Link href="/playlists">Clear search</Link>
              </Button>
            </EmptyContent>
          ) : (
            <EmptyContent>
              <PlaylistCreateDialog />
            </EmptyContent>
          )}
        </Empty>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {playlists.map((playlist) => (
            <Card
              key={playlist.id}
              className="group overflow-hidden pt-0 transition-shadow hover:shadow-md"
            >
              <Link href={`/playlists/${playlist.id}`} className="block">
                <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden bg-muted text-muted-foreground">
                  {playlist.coverThumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={playlist.coverThumbnailUrl}
                      alt=""
                      className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <ListVideo className="size-10" />
                  )}
                  <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                    {playlist.videoCount} {playlist.videoCount === 1 ? "video" : "videos"}
                  </span>
                </div>
              </Link>
              <CardContent className="p-4">
                <Link
                  href={`/playlists/${playlist.id}`}
                  className="line-clamp-2 text-sm font-medium hover:text-primary"
                >
                  {playlist.title}
                </Link>
                <div className="mt-2 flex items-center gap-2">
                  <Badge variant="secondary" className="capitalize">
                    {playlist.visibility}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {playlist.videoCount}{" "}
                    {playlist.videoCount === 1 ? "video" : "videos"}
                    {formatTotal(playlist.totalDurationSeconds)
                      ? ` · ${formatTotal(playlist.totalDurationSeconds)}`
                      : ""}
                  </span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div className="mt-8">
        <Button asChild variant="ghost" size="sm">
          <Link href={`/channel/${channel.handle}`}>View public channel</Link>
        </Button>
      </div>
    </main>
  );
}

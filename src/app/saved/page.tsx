import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { Bookmark } from "lucide-react";
import { VideoCard } from "@/components/video-card";
import { SavedCardActions } from "@/components/saved-card-actions";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { auth } from "@/lib/auth";
import { listSavedVideos, listViewerProgress } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Watch later",
};

export default async function SavedPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q: queryParam } = await searchParams;
  const query = (queryParam ?? "").trim().slice(0, 100);
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/sign-in?redirectTo=/saved");
  }

  const videos = await listSavedVideos(session.user.id, query);
  const progress = await listViewerProgress(
    session.user.id,
    videos.map((video) => video.id),
  );

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Watch later</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Videos you saved to watch later on VYORA.
      </p>

      <form action="/saved" className="mt-4 flex flex-wrap items-center gap-2">
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search Watch later"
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
            href="/saved"
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            Clear
          </Link>
        ) : null}
      </form>

      {query && videos.length > 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          {videos.length} result{videos.length === 1 ? "" : "s"} for “{query}”
        </p>
      ) : null}

      {videos.length === 0 ? (
        <Empty className="mt-8 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Bookmark className="size-6" />
            </EmptyMedia>
            <EmptyTitle>{query ? "No matching videos" : "Nothing saved yet"}</EmptyTitle>
            <EmptyDescription>
              {query
                ? `Nothing in Watch later matches “${query}”. Try a different search.`
                : "Use the Save button on any video to keep it here for later."}
            </EmptyDescription>
          </EmptyHeader>
          {query ? (
            <EmptyContent>
              <Button asChild size="sm" variant="outline">
                <Link href="/saved">Clear search</Link>
              </Button>
            </EmptyContent>
          ) : (
            <EmptyContent>
              <Button asChild size="sm">
                <Link href="/">Browse videos</Link>
              </Button>
            </EmptyContent>
          )}
        </Empty>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {videos.map((video, index) => (
            <VideoCard
              key={video.id}
              video={{ ...video, progressPercent: progress.get(video.id) }}
              action={
                <SavedCardActions
                  videoId={video.id}
                  title={video.title}
                  canMoveUp={!query && index > 0}
                  canMoveDown={!query && index < videos.length - 1}
                />
              }
            />
          ))}
        </div>
      )}
    </main>
  );
}

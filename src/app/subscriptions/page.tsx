import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { Rss } from "lucide-react";
import { VideoCard } from "@/components/video-card";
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
import { listSubscriptionFeed, listSubscribedChannels, listViewerProgress } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Subscriptions",
};

export default async function SubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q: queryParam } = await searchParams;
  const query = (queryParam ?? "").trim().slice(0, 100);
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/sign-in?redirectTo=/subscriptions");
  }

  const [channels, videos] = await Promise.all([
    listSubscribedChannels(session.user.id),
    listSubscriptionFeed(session.user.id, 24, query),
  ]);
  const progress = await listViewerProgress(
    session.user.id,
    videos.map((video) => video.id),
  );

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Subscriptions</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        New videos from the channels you follow.
      </p>

      {channels.length > 0 ? (
        <div className="mt-5 flex flex-wrap gap-2">
          {channels.map((channel) => (
            <Button key={channel.id} asChild variant="secondary" size="sm">
              <Link href={`/channel/${channel.handle}`} className="rounded-full">
                {channel.name}
              </Link>
            </Button>
          ))}
        </div>
      ) : null}

      <form
        action="/subscriptions"
        className="mt-4 flex flex-wrap items-center gap-2"
      >
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search your subscriptions"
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
            href="/subscriptions"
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
              <Rss className="size-6" />
            </EmptyMedia>
            <EmptyTitle>
              {query ? "No matching videos" : "Nothing here yet"}
            </EmptyTitle>
            <EmptyDescription>
              {query
                ? `Nothing in your subscriptions matches “${query}”. Try a different search.`
                : "Subscribe to a channel and its new videos will appear in this feed."}
            </EmptyDescription>
          </EmptyHeader>
          {query ? (
            <EmptyContent>
              <Button asChild size="sm" variant="outline">
                <Link href="/subscriptions">Clear search</Link>
              </Button>
            </EmptyContent>
          ) : (
            <EmptyContent>
              <Button asChild size="sm">
                <Link href="/">Find channels</Link>
              </Button>
            </EmptyContent>
          )}
        </Empty>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {videos.map((video) => (
            <VideoCard key={video.id} video={{ ...video, progressPercent: progress.get(video.id) }} />
          ))}
        </div>
      )}
    </main>
  );
}

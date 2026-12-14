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

export default async function SubscriptionsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/sign-in?redirectTo=/subscriptions");
  }

  const [channels, videos] = await Promise.all([
    listSubscribedChannels(session.user.id),
    listSubscriptionFeed(session.user.id),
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

      {videos.length === 0 ? (
        <Empty className="mt-8 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Rss className="size-6" />
            </EmptyMedia>
            <EmptyTitle>Nothing here yet</EmptyTitle>
            <EmptyDescription>
              Subscribe to a channel and its new videos will appear in this feed.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild size="sm">
              <Link href="/">Find channels</Link>
            </Button>
          </EmptyContent>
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

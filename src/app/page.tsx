import { formatDistanceToNow } from "date-fns";
import Link from "next/link";
import { headers } from "next/headers";
import { PlayCircle, Video } from "lucide-react";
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
import { VideoCard } from "@/components/video-card";
import { auth } from "@/lib/auth";
import {
  listContinueWatching,
  listPublicVideos,
  listSubscriptionFeed,
} from "@/lib/queries";

export default async function HomePage() {
  const session = await auth.api.getSession({ headers: await headers() });

  const [latest, continueWatching, subscribed] = await Promise.all([
    listPublicVideos(24),
    session ? listContinueWatching(session.user.id) : Promise.resolve([]),
    session ? listSubscriptionFeed(session.user.id, 12) : Promise.resolve([]),
  ]);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      {continueWatching.length > 0 ? (
        <section className="mb-10">
          <h2 className="text-lg font-semibold tracking-tight">Continue watching</h2>
          <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {continueWatching.map((entry) => (
              <Card key={entry.id} className="overflow-hidden pt-0">
                <Link href={`/watch/${entry.id}`} className="block">
                  <div className="relative aspect-video w-full bg-muted">
                    {entry.thumbnailUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={entry.thumbnailUrl}
                        alt={entry.title}
                        className="size-full object-cover"
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center text-muted-foreground">
                        <PlayCircle className="size-10" />
                      </div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 h-1 bg-black/40">
                      <div
                        className="h-full bg-brand-cyan"
                        style={{
                          width: `${progressPercent(entry.positionSeconds, entry.durationSeconds)}%`,
                        }}
                      />
                    </div>
                  </div>
                </Link>
                <CardContent className="p-4">
                  <Link
                    href={`/watch/${entry.id}`}
                    className="line-clamp-2 text-sm font-medium hover:underline"
                  >
                    {entry.title}
                  </Link>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatDistanceToNow(entry.watchedAt, { addSuffix: true })}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      {subscribed.length > 0 ? (
        <section className="mb-10">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold tracking-tight">
              From your subscriptions
            </h2>
            <Button asChild variant="ghost" size="sm">
              <Link href="/subscriptions">See all</Link>
            </Button>
          </div>
          <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {subscribed.map((video) => (
              <VideoCard key={video.id} video={video} />
            ))}
          </div>
        </section>
      ) : null}

      <h1 className="text-2xl font-semibold tracking-tight">Latest videos</h1>

      {latest.length === 0 ? (
        <Empty className="mt-8 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Video className="size-6" />
            </EmptyMedia>
            <EmptyTitle>No public videos yet</EmptyTitle>
            <EmptyDescription>
              Upload your first video and publish it to see it here.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <div className="flex gap-2">
              <Button asChild size="sm">
                <Link href="/upload">Upload a video</Link>
              </Button>
            </div>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {latest.map((video) => (
            <VideoCard key={video.id} video={video} />
          ))}
        </div>
      )}
    </main>
  );
}

function progressPercent(position: number | null, duration: number | null) {
  if (!position || !duration || duration <= 0) return 0;
  return Math.min(100, Math.round((position / duration) * 100));
}

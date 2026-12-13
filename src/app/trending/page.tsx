import type { Metadata } from "next";
import Link from "next/link";
import { TrendingUp, Video } from "lucide-react";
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
import { listTrendingVideos } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Trending",
  description: "The most-watched videos on VYORA this week.",
};

export default async function TrendingPage() {
  const videos = await listTrendingVideos(7, 36);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="flex items-center gap-2">
        <TrendingUp className="size-6 text-brand-cyan" />
        <h1 className="text-2xl font-semibold tracking-tight">Trending this week</h1>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        The videos getting the most attention on VYORA over the last seven days.
      </p>

      {videos.length === 0 ? (
        <Empty className="mt-8 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Video className="size-6" />
            </EmptyMedia>
            <EmptyTitle>Nothing trending yet</EmptyTitle>
            <EmptyDescription>
              Watch a few videos and they will start showing up here.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild size="sm">
              <Link href="/">Browse videos</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {videos.map((video) => (
            <VideoCard key={video.id} video={video} />
          ))}
        </div>
      )}
    </main>
  );
}
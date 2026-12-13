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
  description: "The most-watched videos on VYORA.",
};

const RANGES = [
  { value: "1", days: 1, label: "Today" },
  { value: "7", days: 7, label: "This week" },
  { value: "30", days: 30, label: "This month" },
] as const;

type RangeValue = (typeof RANGES)[number]["value"];

function isRange(value: string | undefined): value is RangeValue {
  return value === "1" || value === "7" || value === "30";
}

export default async function TrendingPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const { range: rangeParam } = await searchParams;
  const activeRange: RangeValue = isRange(rangeParam) ? rangeParam : "7";
  const selected =
    RANGES.find((option) => option.value === activeRange) ?? RANGES[1];

  const videos = await listTrendingVideos(selected.days, 36);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="size-6 text-brand-cyan" />
            <h1 className="text-2xl font-semibold tracking-tight">
              Trending {selected.label.toLowerCase()}
            </h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            The videos getting the most attention on VYORA.
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-full border p-1">
          {RANGES.map((option) => (
            <Link
              key={option.value}
              href={option.value === "7" ? "/trending" : `/trending?range=${option.value}`}
              aria-current={activeRange === option.value ? "page" : undefined}
              className={`rounded-full px-3 py-1 text-sm transition-colors ${
                activeRange === option.value
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              {option.label}
            </Link>
          ))}
        </div>
      </div>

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
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {videos.map((video) => (
            <VideoCard key={video.id} video={video} />
          ))}
        </div>
      )}
    </main>
  );
}

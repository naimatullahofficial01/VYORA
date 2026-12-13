import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ListVideo } from "lucide-react";
import { VideoCard } from "@/components/video-card";
import { Card, CardContent } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { getSeriesById, listSeriesEpisodes } from "@/lib/queries";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const series = await getSeriesById(id);
  if (!series) return { title: "Series not found" };
  return {
    title: series.title,
    description: series.description || `Watch ${series.title} on VYORA.`,
  };
}

export default async function SeriesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const series = await getSeriesById(id);
  if (!series) notFound();

  const episodes = await listSeriesEpisodes(id);

  const seasons = new Map<number | null, typeof episodes>();
  for (const episode of episodes) {
    const key = episode.seasonNumber ?? null;
    const bucket = seasons.get(key) ?? [];
    bucket.push(episode);
    seasons.set(key, bucket);
  }
  const orderedSeasons = [...seasons.entries()].sort(([a], [b]) => {
    if (a === null) return 1;
    if (b === null) return -1;
    return a - b;
  });

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="border-b pb-6">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          Series
        </p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">
          {series.title}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          <Link
            href={`/channel/${series.channelHandle}`}
            className="font-medium text-foreground hover:underline"
          >
            {series.channelName}
          </Link>{" "}
          · {episodes.length} episode{episodes.length === 1 ? "" : "s"}
        </p>
        {series.description ? (
          <p className="mt-3 max-w-2xl whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
            {series.description}
          </p>
        ) : null}
      </div>

      {episodes.length === 0 ? (
        <Empty className="mt-8 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ListVideo className="size-6" />
            </EmptyMedia>
            <EmptyTitle>No episodes yet</EmptyTitle>
            <EmptyDescription>
              Episodes will appear here once they are published.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="mt-6 space-y-8">
          {orderedSeasons.map(([season, rows]) => (
            <section key={season ?? "none"}>
              <h2 className="mb-3 text-sm font-semibold tracking-tight">
                {season === null ? "Episodes" : `Season ${season}`}
              </h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {rows.map((episode, index) => (
                  <div key={episode.id} className="space-y-2">
                    <VideoCard video={episode} />
                    <p className="px-1 text-xs text-muted-foreground">
                      {episode.episodeNumber != null
                        ? `Episode ${episode.episodeNumber}`
                        : `Part ${index + 1}`}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {series.description ? (
        <Card className="mt-10">
          <CardContent className="p-5 text-sm text-muted-foreground">
            {series.description}
          </CardContent>
        </Card>
      ) : null}
    </main>
  );
}

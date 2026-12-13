import type { Metadata } from "next";
import Link from "next/link";
import { Search as SearchIcon } from "lucide-react";
import { VideoCard } from "@/components/video-card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { searchVideos, type SearchDuration, type SearchSort } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Search",
};

const SORTS: { value: SearchSort; label: string }[] = [
  { value: "relevance", label: "Relevance" },
  { value: "newest", label: "Newest" },
  { value: "views", label: "Views" },
];

const DURATIONS: { value: SearchDuration; label: string }[] = [
  { value: "short", label: "Under 4 min" },
  { value: "medium", label: "4–20 min" },
  { value: "long", label: "Over 20 min" },
];

function isSort(value: string | undefined): value is SearchSort {
  return value === "relevance" || value === "newest" || value === "views";
}

function isDuration(value: string | undefined): value is SearchDuration {
  return value === "short" || value === "medium" || value === "long";
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sort?: string; duration?: string }>;
}) {
  const { q, sort: sortParam, duration: durationParam } = await searchParams;
  const query = (q ?? "").trim();
  const sort: SearchSort = isSort(sortParam) ? sortParam : "relevance";
  const duration = isDuration(durationParam) ? durationParam : undefined;

  const results = query
    ? await searchVideos(query, { sort, duration, limit: 48 })
    : [];

  function hrefWith(overrides: { sort?: SearchSort; duration?: SearchDuration }) {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    const nextSort = overrides.sort ?? sort;
    const nextDuration = "duration" in overrides ? overrides.duration : duration;
    if (nextSort !== "relevance") params.set("sort", nextSort);
    if (nextDuration) params.set("duration", nextDuration);
    const queryString = params.toString();
    return queryString ? `/search?${queryString}` : "/search";
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">
        {query ? `Results for “${query}”` : "Search"}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {query
          ? `${results.length} video${results.length === 1 ? "" : "s"} found.`
          : "Search videos, channels and descriptions."}
      </p>

      {query ? (
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Sort</span>
            {SORTS.map((option) => (
              <Link
                key={option.value}
                href={hrefWith({ sort: option.value })}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  sort === option.value
                    ? "bg-primary text-primary-foreground"
                    : "border text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                {option.label}
              </Link>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Duration
            </span>
            <Link
              href={hrefWith({ duration: undefined })}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                !duration
                  ? "bg-primary text-primary-foreground"
                  : "border text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              Any
            </Link>
            {DURATIONS.map((option) => (
              <Link
                key={option.value}
                href={hrefWith({ duration: option.value })}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  duration === option.value
                    ? "bg-primary text-primary-foreground"
                    : "border text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                {option.label}
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      {query && results.length === 0 ? (
        <Empty className="mt-8 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchIcon className="size-6" />
            </EmptyMedia>
            <EmptyTitle>No matches</EmptyTitle>
            <EmptyDescription>
              Try a different keyword, sort or duration filter.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : results.length > 0 ? (
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((video) => (
            <VideoCard key={video.id} video={video} />
          ))}
        </div>
      ) : null}
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { ListVideo, Search as SearchIcon } from "lucide-react";
import { VideoCard } from "@/components/video-card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  searchChannels,
  searchPlaylists,
  searchVideos,
  type SearchDuration,
  type SearchSort,
} from "@/lib/queries";
import { CATEGORIES, isCategorySlug } from "@/lib/categories";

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

function summarize(videos: number, channels: number, playlists: number) {
  const parts = [
    `${videos} video${videos === 1 ? "" : "s"}`,
    `${channels} channel${channels === 1 ? "" : "s"}`,
    `${playlists} playlist${playlists === 1 ? "" : "s"}`,
  ];
  return `${parts.join(", ")} found.`;
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sort?: string; duration?: string; category?: string }>;
}) {
  const {
    q,
    sort: sortParam,
    duration: durationParam,
    category: categoryParam,
  } = await searchParams;
  const query = (q ?? "").trim();
  const sort: SearchSort = isSort(sortParam) ? sortParam : "relevance";
  const duration = isDuration(durationParam) ? durationParam : undefined;
  const category =
    categoryParam && isCategorySlug(categoryParam) ? categoryParam : undefined;

  const [results, channelResults, playlistResults] = query
    ? await Promise.all([
        searchVideos(query, { sort, duration, category, limit: 48 }),
        searchChannels(query, 6),
        searchPlaylists(query, 6),
      ])
    : [[], [], []];

  function hrefWith(overrides: {
    sort?: SearchSort;
    duration?: SearchDuration;
    category?: string;
  }) {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    const nextSort = overrides.sort ?? sort;
    const nextDuration = "duration" in overrides ? overrides.duration : duration;
    const nextCategory = "category" in overrides ? overrides.category : category;
    if (nextSort !== "relevance") params.set("sort", nextSort);
    if (nextDuration) params.set("duration", nextDuration);
    if (nextCategory) params.set("category", nextCategory);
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
          ? summarize(results.length, channelResults.length, playlistResults.length)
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
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Category
            </span>
            <Link
              href={hrefWith({ category: undefined })}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                !category
                  ? "bg-primary text-primary-foreground"
                  : "border text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              Any
            </Link>
            {CATEGORIES.map((option) => (
              <Link
                key={option.slug}
                href={hrefWith({ category: option.slug })}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  category === option.slug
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

      {query && results.length === 0 && channelResults.length === 0 && playlistResults.length === 0 ? (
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
      ) : null}

      {channelResults.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-sm font-semibold tracking-tight">Channels</h2>
          <ul className="mt-3 divide-y rounded-lg border">
            {channelResults.map((channel) => (
              <li key={channel.id}>
                <Link
                  href={`/channel/${channel.handle}`}
                  className="flex items-center gap-3 p-3 transition-colors hover:bg-accent"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-sm font-semibold">
                    {channel.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={channel.avatarUrl}
                        alt=""
                        className="size-full object-cover"
                      />
                    ) : (
                      channel.name.slice(0, 1).toUpperCase()
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {channel.name}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      @{channel.handle} · {channel.subscribers} subscriber
                      {channel.subscribers === 1 ? "" : "s"}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {playlistResults.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-sm font-semibold tracking-tight">Playlists</h2>
          <ul className="mt-3 divide-y rounded-lg border">
            {playlistResults.map((playlist) => (
              <li key={playlist.id}>
                <Link
                  href={`/playlists/${playlist.id}`}
                  className="flex items-center justify-between gap-3 p-3 transition-colors hover:bg-accent"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">
                      {playlist.title}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {playlist.channelName} · {playlist.videos} video
                      {playlist.videos === 1 ? "" : "s"}
                    </span>
                  </span>
                  <ListVideo className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {results.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-sm font-semibold tracking-tight">Videos</h2>
          <div className="mt-3 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {results.map((video) => (
              <VideoCard key={video.id} video={video} />
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}

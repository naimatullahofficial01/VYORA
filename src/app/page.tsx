import { formatDistanceToNow } from "date-fns";
import Link from "next/link";
import { headers } from "next/headers";
import { ChevronLeft, ChevronRight, Play, PlayCircle, Sparkles, TrendingUp, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { VideoCard } from "@/components/video-card";
import { ShortsShelf } from "@/components/shorts-shelf";
import { auth } from "@/lib/auth";
import { CATEGORIES, categoryLabel, isCategorySlug } from "@/lib/categories";
import {
  countPublicVideos,
  listCategories,
  listContinueWatching,
  listPublicVideos,
  listShorts,
  listSubscriptionFeed,
  listViewerProgress,
} from "@/lib/queries";

const PAGE_SIZE = 24;

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; category?: string }>;
}) {
  const { page: pageParam, category } = await searchParams;
  const session = await auth.api.getSession({ headers: await headers() });

  const activeCategory =
    category && isCategorySlug(category) ? category : undefined;
  const page = Math.max(1, Number.parseInt(pageParam ?? "1", 10) || 1);
  const offset = (page - 1) * PAGE_SIZE;

  const [latest, total, categories, continueWatching, subscribed, shorts] =
    await Promise.all([
      listPublicVideos(PAGE_SIZE, offset, {
        category: activeCategory,
        format: "long",
      }),
      countPublicVideos({ category: activeCategory, format: "long" }),
      listCategories(),
      session ? listContinueWatching(session.user.id) : Promise.resolve([]),
      session ? listSubscriptionFeed(session.user.id, 12) : Promise.resolve([]),
      listShorts(12),
    ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const progress = session
    ? await listViewerProgress(session.user.id, [
        ...latest.map((video) => video.id),
        ...subscribed.map((video) => video.id),
      ])
    : new Map<string, number>();
  const flatChip =
    "inline-flex items-center rounded-full border px-3 py-1 text-sm transition-colors";
  const activeChip = "border-transparent bg-foreground text-background";
  const idleChip = "text-muted-foreground hover:bg-accent hover:text-foreground";

  const buildHref = (params: { category?: string; page?: number }) => {
    const search = new URLSearchParams();
    if (params.category) search.set("category", params.category);
    if (params.page && params.page > 1) search.set("page", String(params.page));
    const query = search.toString();
    return query ? `/?${query}` : "/";
  };

  const showHero = !activeCategory && page === 1 && latest.length > 0;
  const featured = showHero ? latest[0] : null;
  const gridVideos = showHero ? latest.slice(1) : latest;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      {featured ? (
        <section className="relative mb-12 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm">
          <div className="relative aspect-[16/10] w-full sm:aspect-[21/9]">
            {featured.thumbnailUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={featured.thumbnailUrl}
                alt={featured.title}
                className="size-full object-cover"
              />
            ) : (
              <div className="brand-gradient size-full opacity-90" />
            )}
            <div className="absolute inset-0 hero-glow" />
            <div className="absolute inset-0 hero-scrim" />
            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-9">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white backdrop-blur">
                <TrendingUp className="size-3.5" />
                Featured today
              </span>
              <h1 className="mt-3 max-w-2xl text-balance text-2xl font-bold tracking-tight text-white sm:text-4xl">
                {featured.title}
              </h1>
              <p className="mt-2 text-sm text-white/80">
                {featured.channelName}
                {featured.publishedAt
                  ? ` · ${formatDistanceToNow(featured.publishedAt, { addSuffix: true })}`
                  : ""}
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Button asChild size="lg" className="gap-2">
                  <Link href={`/watch/${featured.id}`}>
                    <Play className="size-4" fill="currentColor" />
                    Play now
                  </Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="secondary"
                  className="bg-white/15 text-white backdrop-blur hover:bg-white/25"
                >
                  <Link href={`/channel/${featured.channelHandle}`}>
                    {featured.channelName}
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {!session ? (
        <section className="mb-10 overflow-hidden rounded-2xl border bg-card">
          <div className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div className="max-w-xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                <Sparkles className="size-3.5" />
                Free to join
              </span>
              <h2 className="mt-3 text-xl font-semibold tracking-tight sm:text-2xl">
                Your place to watch and publish video
              </h2>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Create an account to follow channels, save videos and pick up
                where you left off on any device.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button asChild size="lg">
                <Link href="/auth/sign-up">Create free account</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/auth/sign-in">Sign in</Link>
              </Button>
            </div>
          </div>
        </section>
      ) : null}

      {continueWatching.length > 0 ? (
        <section className="mb-10">
          <h2 className="text-lg font-semibold tracking-tight">Continue watching</h2>
          <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {continueWatching.map((entry) => (
              <Link
                key={entry.id}
                href={`/watch/${entry.id}`}
                className="media-card group block"
              >
                <div className="relative aspect-video w-full overflow-hidden bg-muted">
                  {entry.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={entry.thumbnailUrl}
                      alt={entry.title}
                      className="media-zoom size-full object-cover"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center text-muted-foreground">
                      <PlayCircle className="size-10" />
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-300 group-hover:opacity-100">
                    <span className="flex size-11 items-center justify-center rounded-full bg-background/90 text-foreground shadow-lg backdrop-blur">
                      <Play className="size-4 translate-x-0.5" fill="currentColor" />
                    </span>
                  </div>
                  <div className="absolute inset-x-0 bottom-0 h-1 bg-black/40">
                    <div
                      className="h-full bg-brand-cyan"
                      style={{
                        width: `${progressPercent(entry.positionSeconds, entry.durationSeconds)}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="p-3.5">
                  <p className="line-clamp-2 text-sm font-medium leading-snug tracking-tight">
                    {entry.title}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatDistanceToNow(entry.watchedAt, { addSuffix: true })}
                  </p>
                </div>
              </Link>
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
          <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {subscribed.map((video) => (
              <VideoCard key={video.id} video={{ ...video, progressPercent: progress.get(video.id) }} />
            ))}
          </div>
        </section>
      ) : null}

      {!activeCategory && page === 1 && shorts.length > 0 ? (
        <ShortsShelf
          shorts={shorts.map((short) => ({
            id: short.id,
            title: short.title,
            thumbnailUrl: short.thumbnailUrl,
            channelName: short.channelName,
          }))}
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold tracking-tight">
          {activeCategory ? categoryLabel(activeCategory) : "Latest videos"}
        </h2>
        <Button asChild variant="secondary" size="sm" className="gap-1.5 rounded-full">
          <Link href="/trending">
            <TrendingUp className="size-4" />
            Trending
          </Link>
        </Button>
      </div>

      {categories.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/"
            className={`${flatChip} ${activeCategory ? idleChip : activeChip}`}
          >
            All
          </Link>
          {CATEGORIES.filter((option) =>
            categories.some((row) => row.category === option.slug),
          ).map((option) => (
            <Link
              key={option.slug}
              href={buildHref({ category: option.slug })}
              className={`${flatChip} ${
                activeCategory === option.slug ? activeChip : idleChip
              }`}
            >
              {option.label}
            </Link>
          ))}
        </div>
      ) : null}

      {latest.length === 0 ? (
        <Empty className="mt-8 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Video className="size-6" />
            </EmptyMedia>
            <EmptyTitle>No public videos yet</EmptyTitle>
            <EmptyDescription>
              {activeCategory
                ? "No videos in this category yet. Try another category."
                : "Upload your first video and publish it to see it here."}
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
      ) : gridVideos.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">
          That&apos;s everything for now.{" "}
          <Link href="/trending" className="font-medium text-primary hover:underline">
            Browse trending
          </Link>{" "}
          or upload something new.
        </p>
      ) : (
        <>
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {gridVideos.map((video) => (
              <VideoCard key={video.id} video={{ ...video, progressPercent: progress.get(video.id) }} />
            ))}
          </div>

          {totalPages > 1 ? (
            <nav className="mt-10 flex items-center justify-center gap-3">
              <Button
                asChild
                variant="outline"
                size="sm"
                className={page <= 1 ? "pointer-events-none opacity-50" : ""}
              >
                <Link
                  href={buildHref({
                    category: activeCategory,
                    page: Math.max(1, page - 1),
                  })}
                  aria-disabled={page <= 1}
                >
                  <ChevronLeft className="size-4" />
                  Previous
                </Link>
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {page} of {totalPages}
              </span>
              <Button
                asChild
                variant="outline"
                size="sm"
                className={page >= totalPages ? "pointer-events-none opacity-50" : ""}
              >
                <Link
                  href={buildHref({
                    category: activeCategory,
                    page: Math.min(totalPages, page + 1),
                  })}
                  aria-disabled={page >= totalPages}
                >
                  Next
                  <ChevronRight className="size-4" />
                </Link>
              </Button>
            </nav>
          ) : null}
        </>
      )}
    </main>
  );
}

function progressPercent(position: number | null, duration: number | null) {
  if (!position || !duration || duration <= 0) return 0;
  return Math.min(100, Math.round((position / duration) * 100));
}

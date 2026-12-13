import { formatDistanceToNow } from "date-fns";
import Link from "next/link";
import { headers } from "next/headers";
import { ChevronLeft, ChevronRight, PlayCircle, TrendingUp, Video } from "lucide-react";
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
import { CATEGORIES, categoryLabel, isCategorySlug } from "@/lib/categories";
import {
  countPublicVideos,
  listCategories,
  listContinueWatching,
  listPublicVideos,
  listSubscriptionFeed,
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

  const [latest, total, categories, continueWatching, subscribed] =
    await Promise.all([
      listPublicVideos(PAGE_SIZE, offset, {
        category: activeCategory,
        format: "long",
      }),
      countPublicVideos({ category: activeCategory, format: "long" }),
      listCategories(),
      session ? listContinueWatching(session.user.id) : Promise.resolve([]),
      session ? listSubscriptionFeed(session.user.id, 12) : Promise.resolve([]),
    ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">
          {activeCategory ? categoryLabel(activeCategory) : "Latest videos"}
        </h1>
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
      ) : (
        <>
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {latest.map((video) => (
              <VideoCard key={video.id} video={video} />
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
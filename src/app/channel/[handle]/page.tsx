import { eq } from "drizzle-orm";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { CalendarDays, ListVideo, Rss, Users } from "lucide-react";
import { SubscribeButton } from "@/components/subscribe-button";
import { VideoCard } from "@/components/video-card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { channels } from "@/lib/db/schema/app-schema";
import {
  countSubscribers,
  isSubscribed,
  listChannelVideos,
  listPublicChannelPlaylists,
  listPublicChannelSeries,
  type ChannelVideoSort,
} from "@/lib/queries";
import { getSiteUrl } from "@/lib/site-url";

function channelVideosHref(
  handle: string,
  sort: ChannelVideoSort,
  query: string,
) {
  const params = new URLSearchParams();
  if (sort !== "latest") params.set("sort", sort);
  if (query) params.set("q", query);
  const qs = params.toString();
  return `/channel/${handle}${qs ? `?${qs}` : ""}`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  const channel = await db.query.channels.findFirst({
    where: eq(channels.handle, handle),
  });
  if (!channel) return { title: "Channel" };

  const base = await getSiteUrl();
  const url = `${base}/channel/${channel.handle}`;
  const description =
    channel.description ||
    `Watch videos from ${channel.name} on VYORA.`;

  return {
    title: channel.name,
    description,
    alternates: {
      canonical: url,
      types: {
        "application/rss+xml": `${url}/feed.xml`,
      },
    },
    openGraph: {
      type: "profile",
      title: channel.name,
      description,
      url,
      siteName: "VYORA",
      images: channel.avatarUrl
        ? [{ url: channel.avatarUrl, alt: channel.name }]
        : undefined,
    },
    twitter: {
      card: "summary",
      title: channel.name,
      description,
    },
  };
}

export default async function ChannelPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ tab?: string; sort?: string; q?: string }>;
}) {
  const { handle } = await params;
  const { tab, sort: sortParam, q: queryParam } = await searchParams;
  const activeTab = tab === "about" ? "about" : "videos";
  const sort: ChannelVideoSort =
    sortParam === "popular" || sortParam === "oldest" || sortParam === "title"
      ? sortParam
      : "latest";
  const query = (queryParam ?? "").trim().slice(0, 100);

  const channel = await db.query.channels.findFirst({
    where: eq(channels.handle, handle),
  });
  if (!channel) notFound();

  const session = await auth.api.getSession({ headers: await headers() });
  const isOwner = session?.user.id === channel.userId;
  const [rows, subscriberCount, subscribed, playlists, seriesRows] =
    await Promise.all([
      listChannelVideos(channel.id, 60, sort, query),
      countSubscribers(channel.id),
      session ? isSubscribed(session.user.id, channel.id) : Promise.resolve(false),
      listPublicChannelPlaylists(channel.id),
      listPublicChannelSeries(channel.id),
    ]);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <section className="overflow-hidden rounded-2xl border bg-card">
        <div className="relative h-28 w-full overflow-hidden sm:h-36">
          <div className="brand-gradient absolute inset-0 opacity-90" />
          <div className="absolute inset-0 hero-glow" />
        </div>
        <div className="px-5 pb-5">
          <div className="-mt-10 flex flex-wrap items-end gap-4">
            <div className="flex size-20 items-center justify-center rounded-full border-4 border-card bg-muted text-2xl font-semibold shadow-sm sm:size-24">
              {channel.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
              {!isOwner ? (
                <SubscribeButton
                  channelId={channel.id}
                  initialSubscribed={subscribed}
                  signedIn={Boolean(session)}
                />
              ) : null}
              <a
                href={`/channel/${channel.handle}/feed.xml`}
                className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                title="Subscribe via RSS"
              >
                <Rss className="size-4" />
                RSS
              </a>
            </div>
          </div>

          <div className="mt-4 min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">{channel.name}</h1>
            <p className="text-sm text-muted-foreground">@{channel.handle}</p>
            <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Users className="size-3.5" />
                {subscriberCount} subscriber{subscriberCount === 1 ? "" : "s"}
              </span>
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="size-3.5" />
                Joined {channel.createdAt.toLocaleDateString()}
              </span>
            </div>
            {channel.description ? (
              <p className="mt-3 max-w-2xl whitespace-pre-wrap text-sm text-muted-foreground">
                {channel.description}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <div className="mt-8 flex items-center gap-1 border-b">
        <Link
          href={`/channel/${channel.handle}`}
          className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
            activeTab === "videos"
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Videos
        </Link>
        <Link
          href={`/channel/${channel.handle}?tab=about`}
          className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
            activeTab === "about"
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          About
        </Link>
      </div>

      {activeTab === "about" ? (
        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="rounded-xl border bg-card p-5">
            <h2 className="text-sm font-semibold tracking-tight">Description</h2>
            {channel.description ? (
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                {channel.description}
              </p>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">
                This channel hasn&apos;t added a description yet.
              </p>
            )}
          </div>
          <div className="rounded-xl border bg-card p-5">
            <h2 className="text-sm font-semibold tracking-tight">Details</h2>
            <dl className="mt-3 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Subscribers</dt>
                <dd className="font-medium tabular-nums">{subscriberCount}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Videos</dt>
                <dd className="font-medium tabular-nums">{rows.length}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Joined</dt>
                <dd className="font-medium">
                  {channel.createdAt.toLocaleDateString(undefined, {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  })}
                </dd>
              </div>
            </dl>
            <div className="mt-4 border-t pt-4">
              <a
                href={`/channel/${channel.handle}/feed.xml`}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <Rss className="size-4" />
                Subscribe via RSS
              </a>
            </div>
          </div>
        </div>
      ) : (
        <>
      <div className="mt-10 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Videos</h2>
        <div className="flex items-center gap-1.5">
          {(
            [
              { value: "latest", label: "Latest" },
              { value: "popular", label: "Popular" },
              { value: "oldest", label: "Oldest" },
              { value: "title", label: "A–Z" },
            ] as const
          ).map((option) => (
            <Link
              key={option.value}
              href={channelVideosHref(channel.handle, option.value, query)}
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
      </div>

      <form
        action={`/channel/${channel.handle}`}
        className="mt-4 flex flex-wrap items-center gap-2"
      >
        {sort !== "latest" ? (
          <input type="hidden" name="sort" value={sort} />
        ) : null}
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search this channel"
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
            href={channelVideosHref(channel.handle, sort, "")}
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            Clear
          </Link>
        ) : null}
      </form>

      {query && rows.length > 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          {rows.length} result{rows.length === 1 ? "" : "s"} for “{query}”
        </p>
      ) : null}

      {rows.length === 0 ? (
        <Empty className="mt-6 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Users className="size-6" />
            </EmptyMedia>
            <EmptyTitle>{query ? "No matching videos" : "No public videos"}</EmptyTitle>
            <EmptyDescription>
              {query
                ? `Nothing on this channel matches “${query}”. Try a different search.`
                : isOwner
                  ? "Publish a video to see it listed here."
                  : "This channel has not published any videos yet."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((video) => (
            <VideoCard key={video.id} video={video} />
          ))}
        </div>
      )}

      {seriesRows.length > 0 ? (
        <>
          <h2 className="mt-12 text-lg font-semibold tracking-tight">Series</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {seriesRows.map((row) => (
              <Link
                key={row.id}
                href={`/series/${row.id}`}
                className="rounded-lg border p-4 transition-colors hover:bg-accent"
              >
                <div className="flex items-center gap-2 text-sm font-medium">
                  <ListVideo className="size-4 text-muted-foreground" />
                  {row.title}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {row.episodeCount} episode{row.episodeCount === 1 ? "" : "s"}
                </p>
              </Link>
            ))}
          </div>
        </>
      ) : null}

      {playlists.length > 0 ? (
        <>
          <h2 className="mt-12 text-lg font-semibold tracking-tight">Playlists</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {playlists.map((playlist) => (
              <Link
                key={playlist.id}
                href={`/playlists/${playlist.id}`}
                className="rounded-lg border p-4 transition-colors hover:bg-accent"
              >
                <div className="flex items-center gap-2 text-sm font-medium">
                  <ListVideo className="size-4 text-muted-foreground" />
                  {playlist.title}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {playlist.videoCount}{" "}
                  {playlist.videoCount === 1 ? "video" : "videos"}
                </p>
              </Link>
            ))}
          </div>
        </>
      ) : null}
        </>
      )}
    </main>
  );
}

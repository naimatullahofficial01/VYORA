import { and, eq } from "drizzle-orm";
import { formatDistanceToNow } from "date-fns";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { Shuffle } from "lucide-react";
import { CommentsSection, type CommentDto } from "@/components/comments-section";
import { EmbedButton } from "@/components/embed-button";
import { ShareButton } from "@/components/share-button";
import { TheaterToggle, WatchGrid } from "@/components/watch-grid";
import { WatchShortcuts } from "@/components/watch-shortcuts";
import { ReactionButtons } from "@/components/reaction-buttons";
import { SaveVideoButton } from "@/components/save-video-button";
import { SaveToPlaylistButton } from "@/components/save-to-playlist-button";
import { SubscribeButton } from "@/components/subscribe-button";
import { VideoListItem } from "@/components/video-list-item";
import { WatchPlayer } from "@/components/watch-player";
import { ViewTracker } from "@/components/view-tracker";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { videos } from "@/lib/db/schema/app-schema";
import {
  countReactions,
  countViews,
  getViewerReaction,
  isSaved,
  isSubscribed,
  getSeriesContext,
  getPlaylistContext,
  listPublicPlaylistsContaining,
  listRelatedVideos,
  listVideoCaptions,
  listVideoCommentsPage,
} from "@/lib/queries";
import { categoryLabel } from "@/lib/categories";
import { parseChapters } from "@/lib/chapters";
import { parseStartSeconds } from "@/lib/watch";
import { getSiteUrl } from "@/lib/site-url";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const video = await db.query.videos.findFirst({
    where: eq(videos.id, id),
    with: { channel: true },
  });
  if (!video || video.visibility !== "public") {
    return { title: "Video" };
  }

  const base = await getSiteUrl();
  const url = `${base}/watch/${video.id}`;
  const description =
    video.description?.slice(0, 200) ||
    `${video.title} by ${video.channel.name} on VYORA.`;

  return {
    title: video.title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "video.other",
      title: video.title,
      description,
      url,
      siteName: "VYORA",
      images: video.thumbnailUrl
        ? [{ url: video.thumbnailUrl, alt: video.title }]
        : undefined,
      videos: video.playbackUrl
        ? [{ url: video.playbackUrl, type: "application/x-mpegURL" }]
        : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: video.title,
      description,
      images: video.thumbnailUrl ? [video.thumbnailUrl] : undefined,
    },
  };
}

export default async function WatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ list?: string; t?: string; shuffle?: string }>;
}) {
  const { id } = await params;
  const { list: listParam, t: startParam, shuffle: shuffleParam } = await searchParams;

  const parsedStart = parseStartSeconds(startParam);
  const startAt = parsedStart;
  const shuffle = shuffleParam === "1" || shuffleParam === "true";

  const video = await db.query.videos.findFirst({
    where: eq(videos.id, id),
    with: { channel: true },
  });
  if (!video) notFound();

  const session = await auth.api.getSession({ headers: await headers() });
  const isOwner = session?.user.id === video.channel.userId;
  if (video.visibility !== "public" && !isOwner) notFound();

  const [commentPage, likes, dislikes, viewerReaction, subscribed, views, saved] =
    await Promise.all([
      listVideoCommentsPage({
        videoId: video.id,
        viewerId: session?.user.id ?? null,
        isOwner,
        sort: "newest",
      }),
      countReactions(video.id, "like"),
      countReactions(video.id, "dislike"),
      session ? getViewerReaction(video.id, session.user.id) : Promise.resolve(null),
      session ? isSubscribed(session.user.id, video.channelId) : Promise.resolve(false),
      countViews(video.id),
      session ? isSaved(session.user.id, video.id) : Promise.resolve(false),
    ]);

  const historyEntry = session
    ? await db.query.watchHistory.findFirst({
        where: (table, { and, eq }) =>
          and(eq(table.userId, session.user.id), eq(table.videoId, video.id)),
      })
    : undefined;

  const related = (
    await listRelatedVideos(
      video.id,
      video.channelId,
      video.category,
      video.tags,
      12,
    )
  );

  const seriesContext = await getSeriesContext(video.id);

  const [playlistContext, appearsIn] = await Promise.all([
    listParam
      ? getPlaylistContext(listParam, video.id, { shuffle })
      : Promise.resolve(null),
    video.visibility === "public"
      ? listPublicPlaylistsContaining(video.id)
      : Promise.resolve([]),
  ]);
  const activePlaylist =
    playlistContext &&
    (playlistContext.playlist.visibility === "public" || isOwner)
      ? playlistContext
      : null;
  const playlistHref = (videoId: string) =>
    activePlaylist
      ? `/watch/${videoId}?list=${activePlaylist.playlist.id}${shuffle ? "&shuffle=1" : ""}`
      : `/watch/${videoId}`;

  const captionRows = await listVideoCaptions(video.id);
  const captions = captionRows.map((caption) => ({
    src: caption.url,
    language: caption.language,
    label: caption.label,
  }));

  const chapters =
    video.status === "ready" ? parseChapters(video.description) : [];

  const playlistNext = activePlaylist?.next ?? null;
  const nextVideo = playlistNext
    ? {
        id: playlistNext.id,
        title: playlistNext.title,
        thumbnailUrl: playlistNext.thumbnailUrl,
        channelName: playlistNext.channelName,
        href: playlistHref(playlistNext.id),
      }
    : related[0]
      ? {
          id: related[0].id,
          title: related[0].title,
          thumbnailUrl: related[0].thumbnailUrl,
          channelName: related[0].channelName,
          href: `/watch/${related[0].id}`,
        }
      : null;

  const initialComments: CommentDto[] = commentPage.comments.map((comment) => ({
    id: comment.id,
    videoId: comment.videoId,
    parentId: comment.parentId,
    body: comment.body,
    status: comment.status,
    reportedCount: comment.reportedCount,
    createdAt: comment.createdAt.toISOString(),
    updatedAt: comment.updatedAt.toISOString(),
    author: {
      id: comment.author.id,
      name: comment.author.name,
      image: comment.author.image,
    },
  }));

  return (
    <main className="w-full px-4 py-8">
      <WatchGrid
        main={
          <>
          {video.status === "ready" && video.playbackUrl ? (
            <WatchPlayer
              src={video.playbackUrl}
              poster={video.thumbnailUrl}
              videoId={video.id}
              trackProgress={Boolean(session)}
              initialPositionSeconds={startAt ?? historyEntry?.positionSeconds ?? 0}
              captions={captions}
              chapters={chapters}
              nextVideo={nextVideo}
            />
          ) : (
            <div className="flex aspect-video w-full items-center justify-center rounded-xl border bg-muted text-sm text-muted-foreground">
              {video.status === "failed"
                ? "This video could not be processed."
                : "This video is still processing."}
            </div>
          )}

          {video.visibility === "public" ? (
            <ViewTracker videoId={video.id} />
          ) : null}

          <h1 className="mt-5 text-balance text-xl font-semibold tracking-tight sm:text-2xl">
            {video.title}
          </h1>

          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            <span>
              {views.toLocaleString("en-US")} {views === 1 ? "view" : "views"}
            </span>
            {video.publishedAt ? (
              <>
                <span aria-hidden className="size-1 rounded-full bg-current opacity-60" />
                <span>
                  {formatDistanceToNow(video.publishedAt, { addSuffix: true })}
                </span>
              </>
            ) : null}
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-y py-3">
            <div className="flex items-center gap-3">
              <Link
                href={`/channel/${video.channel.handle}`}
                className="flex size-10 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground transition-colors hover:bg-accent"
              >
                {video.channel.name.slice(0, 1).toUpperCase()}
              </Link>
              <div className="min-w-0">
                <Link
                  href={`/channel/${video.channel.handle}`}
                  className="block truncate text-sm font-semibold hover:text-primary"
                >
                  {video.channel.name}
                </Link>
                <p className="text-xs text-muted-foreground">
                  @{video.channel.handle}
                </p>
              </div>
              {!isOwner ? (
                <SubscribeButton
                  channelId={video.channelId}
                  initialSubscribed={subscribed}
                  signedIn={Boolean(session)}
                />
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <ReactionButtons
                videoId={video.id}
                initialReaction={viewerReaction}
                initialLikes={likes}
                initialDislikes={dislikes}
                signedIn={Boolean(session)}
              />
              <SaveVideoButton
                videoId={video.id}
                initialSaved={saved}
                signedIn={Boolean(session)}
              />
              <SaveToPlaylistButton
                videoId={video.id}
                signedIn={Boolean(session)}
              />
              <ShareButton videoId={video.id} title={video.title} />
              <TheaterToggle />
              <EmbedButton videoId={video.id} title={video.title} />
              <WatchShortcuts />
            </div>
          </div>

          {video.description ? (
            <div className="mt-4 rounded-xl bg-muted/50 p-4">
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
                {video.description}
              </p>
            </div>
          ) : null}

          {seriesContext ? (
            <div className="mt-5 rounded-xl border bg-card p-4">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Series
              </p>
              <Link
                href={`/series/${seriesContext.series.id}`}
                className="mt-1 block text-sm font-semibold hover:underline"
              >
                {seriesContext.series.title}
              </Link>
              {seriesContext.index >= 0 ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Episode {seriesContext.index + 1} of {seriesContext.episodes.length}
                  {video.seasonNumber != null
                    ? ` · Season ${video.seasonNumber}`
                    : ""}
                  {video.episodeNumber != null
                    ? ` · Episode ${video.episodeNumber}`
                    : ""}
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                {seriesContext.previous ? (
                  <Link
                    href={`/watch/${seriesContext.previous.id}`}
                    className="rounded-md border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-accent"
                  >
                    ← {seriesContext.previous.title}
                  </Link>
                ) : null}
                {seriesContext.next ? (
                  <Link
                    href={`/watch/${seriesContext.next.id}`}
                    className="rounded-md border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-accent"
                  >
                    {seriesContext.next.title} →
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}

          {activePlaylist ? (
            <div className="mt-5 rounded-xl border bg-card p-4">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Playlist
              </p>
              <Link
                href={`/playlists/${activePlaylist.playlist.id}`}
                className="mt-1 block text-sm font-semibold hover:underline"
              >
                {activePlaylist.playlist.title}
              </Link>
              <p className="mt-1 text-xs text-muted-foreground">
                Video {activePlaylist.index + 1} of {activePlaylist.items.length}
                {shuffle ? " · Shuffled" : ""}
              </p>
              <div className="mt-2">
                <Link
                  href={
                    shuffle
                      ? `/watch/${video.id}?list=${activePlaylist.playlist.id}`
                      : `/watch/${video.id}?list=${activePlaylist.playlist.id}&shuffle=1`
                  }
                  className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent"
                >
                  <Shuffle className="size-3.5" />
                  {shuffle ? "Shuffle on" : "Shuffle"}
                </Link>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {activePlaylist.previous ? (
                  <Link
                    href={playlistHref(activePlaylist.previous.id)}
                    className="rounded-md border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-accent"
                  >
                    ← {activePlaylist.previous.title}
                  </Link>
                ) : null}
                {activePlaylist.next ? (
                  <Link
                    href={playlistHref(activePlaylist.next.id)}
                    className="rounded-md border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-accent"
                  >
                    {activePlaylist.next.title} →
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}

          {!activePlaylist && appearsIn.length > 0 ? (
            <div className="mt-5 rounded-xl border bg-card p-4">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Appears in
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {appearsIn.map((playlist) => (
                  <Link
                    key={playlist.id}
                    href={`/watch/${video.id}?list=${playlist.id}`}
                    className="rounded-md border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-accent"
                  >
                    {playlist.title}
                    <span className="ml-1 text-muted-foreground">
                      · {playlist.videoCount}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link
              href={`/?category=${encodeURIComponent(video.category)}`}
              className="rounded-full bg-accent px-2.5 py-1 text-xs font-medium capitalize text-accent-foreground transition-colors hover:bg-accent/70"
            >
              {categoryLabel(video.category)}
            </Link>
            {video.tags.map((tag) => (
              <Link
                key={tag}
                href={`/search?q=${encodeURIComponent(tag)}`}
                className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                #{tag}
              </Link>
            ))}
          </div>

          <CommentsSection
            videoId={video.id}
            initialComments={initialComments}
            initialTotal={commentPage.total}
            initialHasMore={commentPage.hasMore}
            initialSort="newest"
            signedIn={Boolean(session)}
            signedInUserId={session?.user.id ?? null}
          />
        </>
        }
        aside={
          <>
          {activePlaylist ? (
            <div className="overflow-hidden rounded-xl border bg-card">
              <div className="border-b px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold tracking-tight">
                    {activePlaylist.playlist.title}
                  </p>
                  <span className="text-xs text-muted-foreground">
                    {activePlaylist.index + 1}/{activePlaylist.items.length}
                  </span>
                </div>
                <Link
                  href={`/playlists/${activePlaylist.playlist.id}`}
                  className="mt-0.5 inline-block text-xs text-muted-foreground hover:text-foreground hover:underline"
                >
                  View playlist
                </Link>
              </div>
              <ol className="max-h-[32rem] overflow-y-auto p-1.5">
                {activePlaylist.items.map((item, index) => {
                  const current = index === activePlaylist.index;
                  return (
                    <li key={item.id}>
                      <Link
                        href={playlistHref(item.id)}
                        aria-current={current ? "true" : undefined}
                        className={`flex gap-2.5 rounded-md p-1.5 transition-colors ${
                          current ? "bg-primary/10" : "hover:bg-accent/60"
                        }`}
                      >
                        <span className="w-4 shrink-0 pt-1 text-center text-[11px] tabular-nums text-muted-foreground">
                          {current ? (
                            <span className="text-primary">▶</span>
                          ) : (
                            index + 1
                          )}
                        </span>
                        <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded bg-muted">
                          {item.thumbnailUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.thumbnailUrl}
                              alt={item.title}
                              className="size-full object-cover"
                            />
                          ) : (
                            <div className="brand-gradient size-full opacity-80" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 py-0.5">
                          <p
                            className={`line-clamp-2 text-xs font-medium leading-snug ${
                              current ? "text-primary" : ""
                            }`}
                          >
                            {item.title}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                            {item.channelName}
                          </p>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : (
            <>
              <h2 className="text-sm font-semibold tracking-tight">
                Related videos
              </h2>
              {related.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  No related videos yet.
                </p>
              ) : (
                <div className="mt-3 space-y-1">
                  {related.map((row) => (
                    <VideoListItem key={row.id} video={row} />
                  ))}
                </div>
              )}
            </>
          )}
          </>
        }
      />
    </main>
  );
}

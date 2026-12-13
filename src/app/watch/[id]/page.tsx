import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { CommentsSection, type CommentDto } from "@/components/comments-section";
import { EmbedButton } from "@/components/embed-button";
import { ReactionButtons } from "@/components/reaction-buttons";
import { SaveVideoButton } from "@/components/save-video-button";
import { SaveToPlaylistButton } from "@/components/save-to-playlist-button";
import { SubscribeButton } from "@/components/subscribe-button";
import { VideoCard } from "@/components/video-card";
import { VideoPlayer } from "@/components/video-player";
import { ViewTracker } from "@/components/view-tracker";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { comments, videos } from "@/lib/db/schema/app-schema";
import {
  countReactions,
  countViews,
  getViewerReaction,
  isSaved,
  isSubscribed,
  listChannelVideos,
  listVideoCaptions,
} from "@/lib/queries";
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
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const video = await db.query.videos.findFirst({
    where: eq(videos.id, id),
    with: { channel: true },
  });
  if (!video) notFound();

  const session = await auth.api.getSession({ headers: await headers() });
  const isOwner = session?.user.id === video.channel.userId;
  if (video.visibility !== "public" && !isOwner) notFound();

  const [commentRows, likes, dislikes, viewerReaction, subscribed, views, saved] =
    await Promise.all([
      db.query.comments.findMany({
        where: eq(comments.videoId, video.id),
        with: { author: true },
        orderBy: (table, { asc }) => [asc(table.createdAt)],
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

  const related = (await listChannelVideos(video.channelId, 13)).filter(
    (row) => row.id !== video.id,
  );

  const captionRows = await listVideoCaptions(video.id);
  const captions = captionRows.map((caption) => ({
    src: caption.url,
    language: caption.language,
    label: caption.label,
  }));

  const initialComments: CommentDto[] = commentRows.map((comment) => ({
    id: comment.id,
    videoId: comment.videoId,
    parentId: comment.parentId,
    body: comment.body,
    createdAt: comment.createdAt.toISOString(),
    updatedAt: comment.updatedAt.toISOString(),
    author: {
      id: comment.author.id,
      name: comment.author.name,
      image: comment.author.image,
    },
  }));

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          {video.status === "ready" && video.playbackUrl ? (
            <VideoPlayer
              src={video.playbackUrl}
              poster={video.thumbnailUrl}
              videoId={video.id}
              trackProgress={Boolean(session)}
              initialPositionSeconds={historyEntry?.positionSeconds ?? 0}
              captions={captions}
            />
          ) : (
            <div className="flex aspect-video w-full items-center justify-center rounded-lg bg-muted text-sm text-muted-foreground">
              {video.status === "failed"
                ? "This video could not be processed."
                : "This video is still processing."}
            </div>
          )}

          {video.visibility === "public" ? (
            <ViewTracker videoId={video.id} />
          ) : null}

          <h1 className="mt-5 text-xl font-semibold tracking-tight">
            {video.title}
          </h1>

          <p className="mt-1 text-sm text-muted-foreground">
            {views.toLocaleString("en-US")}{" "}
            {views === 1 ? "view" : "views"}
          </p>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-full bg-muted text-sm font-medium">
                {video.channel.name.slice(0, 1).toUpperCase()}
              </div>
              <div>
                <a
                  href={`/channel/${video.channel.handle}`}
                  className="text-sm font-medium hover:underline"
                >
                  {video.channel.name}
                </a>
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

            <div className="flex items-center gap-2">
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
              <EmbedButton videoId={video.id} title={video.title} />
            </div>
          </div>

          {video.description ? (
            <p className="mt-5 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
              {video.description}
            </p>
          ) : null}

          <CommentsSection
            videoId={video.id}
            initialComments={initialComments}
            signedIn={Boolean(session)}
            signedInUserId={session?.user.id ?? null}
          />
        </div>

        <aside className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight">
            More from {video.channel.name}
          </h2>
          {related.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              No other public videos yet.
            </p>
          ) : (
            <div className="mt-3 space-y-4">
              {related.map((row) => (
                <VideoCard key={row.id} video={row} />
              ))}
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}

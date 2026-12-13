import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  channels,
  subscriptions,
  videos,
  videoReactions,
  watchHistory,
} from "@/lib/db/schema/app-schema";

export const publicVideoSelect = {
  id: videos.id,
  title: videos.title,
  thumbnailUrl: videos.thumbnailUrl,
  durationSeconds: videos.durationSeconds,
  publishedAt: videos.publishedAt,
  channelId: videos.channelId,
  channelName: channels.name,
  channelHandle: channels.handle,
} as const;

export async function listPublicVideos(limit = 24) {
  return db
    .select(publicVideoSelect)
    .from(videos)
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(and(eq(videos.visibility, "public"), eq(videos.status, "ready")))
    .orderBy(desc(videos.publishedAt))
    .limit(limit);
}

export async function listChannelVideos(channelId: string, limit = 50) {
  return db
    .select(publicVideoSelect)
    .from(videos)
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(and(eq(videos.channelId, channelId), eq(videos.visibility, "public")))
    .orderBy(desc(videos.publishedAt))
    .limit(limit);
}

export async function listSubscriptionFeed(userId: string, limit = 24) {
  return db
    .select(publicVideoSelect)
    .from(videos)
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .innerJoin(
      subscriptions,
      and(
        eq(subscriptions.channelId, channels.id),
        eq(subscriptions.subscriberId, userId),
      ),
    )
    .where(and(eq(videos.visibility, "public"), eq(videos.status, "ready")))
    .orderBy(desc(videos.publishedAt))
    .limit(limit);
}

export async function listContinueWatching(userId: string, limit = 12) {
  return db
    .select({
      ...publicVideoSelect,
      positionSeconds: watchHistory.positionSeconds,
      watchedAt: watchHistory.watchedAt,
      completed: watchHistory.completed,
    })
    .from(watchHistory)
    .innerJoin(videos, eq(watchHistory.videoId, videos.id))
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(
      and(
        eq(watchHistory.userId, userId),
        eq(watchHistory.completed, false),
        eq(videos.visibility, "public"),
      ),
    )
    .orderBy(desc(watchHistory.watchedAt))
    .limit(limit);
}

export async function listWatchHistory(userId: string, limit = 60) {
  return db
    .select({
      ...publicVideoSelect,
      positionSeconds: watchHistory.positionSeconds,
      watchedAt: watchHistory.watchedAt,
      completed: watchHistory.completed,
    })
    .from(watchHistory)
    .innerJoin(videos, eq(watchHistory.videoId, videos.id))
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(eq(watchHistory.userId, userId))
    .orderBy(desc(watchHistory.watchedAt))
    .limit(limit);
}

export async function searchVideos(query: string, limit = 40) {
  const term = `%${query}%`;
  return db
    .select(publicVideoSelect)
    .from(videos)
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(
      and(
        eq(videos.visibility, "public"),
        eq(videos.status, "ready"),
        or(
          ilike(videos.title, term),
          ilike(videos.description, term),
          ilike(channels.name, term),
          ilike(channels.handle, term),
        ),
      ),
    )
    .orderBy(desc(videos.publishedAt))
    .limit(limit);
}

export async function listSubscribedChannels(userId: string) {
  return db
    .select({
      id: channels.id,
      name: channels.name,
      handle: channels.handle,
      avatarUrl: channels.avatarUrl,
      createdAt: channels.createdAt,
    })
    .from(subscriptions)
    .innerJoin(channels, eq(subscriptions.channelId, channels.id))
    .where(eq(subscriptions.subscriberId, userId))
    .orderBy(desc(subscriptions.createdAt));
}

export async function countSubscribers(channelId: string) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(subscriptions)
    .where(eq(subscriptions.channelId, channelId));
  return row?.count ?? 0;
}

export async function countReactions(videoId: string, kind: "like" | "dislike") {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(videoReactions)
    .where(and(eq(videoReactions.videoId, videoId), eq(videoReactions.kind, kind)));
  return row?.count ?? 0;
}

export async function getViewerReaction(videoId: string, userId: string) {
  const row = await db.query.videoReactions.findFirst({
    where: and(eq(videoReactions.videoId, videoId), eq(videoReactions.userId, userId)),
  });
  return row?.kind ?? null;
}

export async function isSubscribed(subscriberId: string, channelId: string) {
  const row = await db.query.subscriptions.findFirst({
    where: and(
      eq(subscriptions.subscriberId, subscriberId),
      eq(subscriptions.channelId, channelId),
    ),
  });
  return Boolean(row);
}

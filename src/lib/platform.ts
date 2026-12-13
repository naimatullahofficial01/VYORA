import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import {
  channels,
  comments,
  videos,
  videoViews,
} from "@/lib/db/schema/app-schema";

/**
 * Platform owners are configured through a comma-separated ADMIN_EMAILS env
 * var. Emails are compared case-insensitively. When the var is unset nobody is
 * an admin, so the surface stays locked by default.
 */
export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

export function isPlatformAdmin(email: string | null | undefined): boolean {
  if (!email) return false;
  return adminEmails().includes(email.toLowerCase());
}

export type PlatformOverview = {
  users: number;
  channels: number;
  videos: number;
  publicVideos: number;
  processingVideos: number;
  failedVideos: number;
  comments: number;
  views: number;
  viewsLast7Days: number;
};

export async function getPlatformOverview(): Promise<PlatformOverview> {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [userRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users);
  const [channelRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(channels);
  const [videoRow] = await db
    .select({
      total: sql<number>`count(*)::int`,
      publicReady: sql<number>`count(*) filter (where ${videos.visibility} = 'public' and ${videos.status} = 'ready')::int`,
      processing: sql<number>`count(*) filter (where ${videos.status} in ('uploading','processing'))::int`,
      failed: sql<number>`count(*) filter (where ${videos.status} = 'failed')::int`,
    })
    .from(videos);
  const [commentRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(comments);
  const [viewRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(videoViews);
  const [recentViewRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(videoViews)
    .where(gte(videoViews.viewedAt, since));

  return {
    users: userRow?.count ?? 0,
    channels: channelRow?.count ?? 0,
    videos: videoRow?.total ?? 0,
    publicVideos: videoRow?.publicReady ?? 0,
    processingVideos: videoRow?.processing ?? 0,
    failedVideos: videoRow?.failed ?? 0,
    comments: commentRow?.count ?? 0,
    views: viewRow?.count ?? 0,
    viewsLast7Days: recentViewRow?.count ?? 0,
  };
}

export type AdminChannelRow = {
  id: string;
  name: string;
  handle: string;
  ownerEmail: string;
  videoCount: number;
  subscriberCount: number;
  createdAt: Date;
};

export async function listAdminChannels(limit = 50): Promise<AdminChannelRow[]> {
  const rows = await db
    .select({
      id: channels.id,
      name: channels.name,
      handle: channels.handle,
      ownerEmail: users.email,
      createdAt: channels.createdAt,
      videoCount: sql<number>`(
        select count(*)::int from ${videos}
        where ${videos.channelId} = "channels"."id"
      )`,
      subscriberCount: sql<number>`(
        select count(*)::int from "subscriptions"
        where "subscriptions"."channel_id" = "channels"."id"
      )`,
    })
    .from(channels)
    .innerJoin(users, eq(channels.userId, users.id))
    .orderBy(desc(channels.createdAt))
    .limit(limit);
  return rows;
}

export type AdminVideoRow = {
  id: string;
  title: string;
  status: string;
  visibility: string;
  channelName: string;
  channelHandle: string;
  createdAt: Date;
};

export async function listRecentPlatformVideos(
  limit = 20,
): Promise<AdminVideoRow[]> {
  return db
    .select({
      id: videos.id,
      title: videos.title,
      status: videos.status,
      visibility: videos.visibility,
      channelName: channels.name,
      channelHandle: channels.handle,
      createdAt: videos.createdAt,
    })
    .from(videos)
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .orderBy(desc(videos.createdAt))
    .limit(limit);
}

export async function countFlaggedComments(): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(comments)
    .where(
      and(
        eq(comments.status, "published"),
        sql`${comments.reportedCount} > 0`,
      ),
    );
  return row?.count ?? 0;
}

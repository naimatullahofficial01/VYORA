import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { notificationPreferences } from "@/lib/db/schema/app-schema";

export type NotificationKind = "new_video" | "comment" | "reply" | "comment_like";

export type NotificationPreferences = {
  newVideo: boolean;
  comments: boolean;
  replies: boolean;
};

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  newVideo: true,
  comments: true,
  replies: true,
};

const KIND_COLUMN = {
  new_video: notificationPreferences.newVideo,
  comment: notificationPreferences.comments,
  reply: notificationPreferences.replies,
  comment_like: notificationPreferences.comments,
} as const;

/**
 * Preferences are created lazily, so a missing row means "everything on".
 * That keeps existing accounts receiving notifications until they opt out.
 */
export async function getNotificationPreferences(
  userId: string,
): Promise<NotificationPreferences> {
  const row = await db.query.notificationPreferences.findFirst({
    where: eq(notificationPreferences.userId, userId),
  });
  if (!row) return DEFAULT_NOTIFICATION_PREFERENCES;
  return {
    newVideo: row.newVideo,
    comments: row.comments,
    replies: row.replies,
  };
}

export async function saveNotificationPreferences(
  userId: string,
  preferences: NotificationPreferences,
): Promise<NotificationPreferences> {
  const [row] = await db
    .insert(notificationPreferences)
    .values({ userId, ...preferences, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: notificationPreferences.userId,
      set: { ...preferences, updatedAt: new Date() },
    })
    .returning();
  return {
    newVideo: row.newVideo,
    comments: row.comments,
    replies: row.replies,
  };
}

/**
 * Returns the subset of `userIds` that still want notifications of this kind.
 * A single query keeps subscriber fan-out cheap and avoids N+1 lookups.
 */
export async function filterNotifiableUserIds(
  userIds: string[],
  kind: NotificationKind,
): Promise<string[]> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return [];

  const disabled = await db
    .select({ userId: notificationPreferences.userId })
    .from(notificationPreferences)
    .where(
      and(
        inArray(notificationPreferences.userId, unique),
        eq(KIND_COLUMN[kind], false),
      ),
    );

  if (disabled.length === 0) return unique;
  const blocked = new Set(disabled.map((row) => row.userId));
  return unique.filter((id) => !blocked.has(id));
}

export async function canNotifyUser(userId: string, kind: NotificationKind) {
  const allowed = await filterNotifiableUserIds([userId], kind);
  return allowed.length === 1;
}

import {
  and,
  asc,
  desc,
  eq,
  getTableName,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import { db } from "@/lib/db";
import { user as authUser } from "@/lib/db/schema/auth-schema";
import { normalizeTag } from "@/lib/categories";
import { shuffleFrom } from "@/lib/playlist-shuffle";
import {
  channels,
  commentLikes,
  comments,
  notifications,
  playlistVideos,
  playlists,
  savedVideos,
  series,
  subscriptions,
  videos,
  videoCaptions,
  videoReactions,
  videoViews,
  watchHistory,
} from "@/lib/db/schema/app-schema";

// Drizzle renders a plain column reference inside a `sql` template without its
// table name, so a correlated subquery would compare the inner table's column
// with itself. Qualifying the outer reference keeps the subquery correct.
const videosIdRef = sql.raw(`"${getTableName(videos)}"."id"`);
const playlistsIdRef = sql.raw(`"${getTableName(playlists)}"."id"`);
const seriesIdRef = sql.raw(`"${getTableName(series)}"."id"`);
const channelsIdRef = sql.raw(`"${getTableName(channels)}"."id"`);
const commentsIdRef = sql.raw(`"${getTableName(comments)}"."id"`);

// Drizzle expands a JS array inside a `sql` template into a parenthesised tuple
// of parameters, which Postgres rejects on the right side of `= any(...)`.
// Build a real array literal instead.
function textArrayParam(values: string[]) {
  if (values.length === 0) return sql`'{}'::text[]`;
  return sql`array[${sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  )}]::text[]`;
}

export const publicVideoSelect = {
  id: videos.id,
  title: videos.title,
  thumbnailUrl: videos.thumbnailUrl,
  durationSeconds: videos.durationSeconds,
  publishedAt: videos.publishedAt,
  channelId: videos.channelId,
  channelName: channels.name,
  channelHandle: channels.handle,
  category: videos.category,
  tags: videos.tags,
  format: videos.format,
  viewCount: sql<number>`(
    select count(*)::int
    from ${videoViews}
    where ${videoViews.videoId} = ${videosIdRef}
  )`,
} as const;

export async function listPublicVideos(
  limit = 24,
  offset = 0,
  options: { category?: string; tag?: string; format?: "long" | "short" } = {},
) {
  const filters = [
    eq(videos.visibility, "public"),
    eq(videos.status, "ready"),
  ];
  if (options.category) filters.push(eq(videos.category, options.category));
  if (options.tag) filters.push(sql`${options.tag} = any(${videos.tags})`);
  if (options.format) filters.push(eq(videos.format, options.format));

  return db
    .select(publicVideoSelect)
    .from(videos)
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(and(...filters))
    .orderBy(desc(videos.publishedAt))
    .limit(limit)
    .offset(offset);
}

export async function listShorts(limit = 20, offset = 0) {
  return db
    .select({
      ...publicVideoSelect,
      playbackUrl: videos.playbackUrl,
      description: videos.description,
    })
    .from(videos)
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(
      and(
        eq(videos.visibility, "public"),
        eq(videos.status, "ready"),
        eq(videos.format, "short"),
      ),
    )
    .orderBy(desc(videos.publishedAt))
    .limit(limit)
    .offset(offset);
}

export async function countPublicVideos(
  options: { category?: string; tag?: string; format?: "long" | "short" } = {},
) {
  const filters = [
    eq(videos.visibility, "public"),
    eq(videos.status, "ready"),
  ];
  if (options.category) filters.push(eq(videos.category, options.category));
  if (options.tag) filters.push(sql`${options.tag} = any(${videos.tags})`);
  if (options.format) filters.push(eq(videos.format, options.format));

  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(videos)
    .where(and(...filters));
  return row?.count ?? 0;
}

export async function listCategories() {
  return db
    .select({
      category: videos.category,
      count: sql<number>`count(*)::int`,
    })
    .from(videos)
    .where(and(eq(videos.visibility, "public"), eq(videos.status, "ready")))
    .groupBy(videos.category)
    .orderBy(desc(sql`count(*)`));
}

export async function listTrendingVideos(days = 7, limit = 24) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const trendViews = sql<number>`count(${videoViews.id})::int`;

  // Inner join keeps only videos that actually have views inside the window;
  // a left join would surface zero-view videos at the bottom of the list.
  return db
    .select({
      ...publicVideoSelect,
      trendViews,
    })
    .from(videos)
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .innerJoin(
      videoViews,
      and(eq(videoViews.videoId, videos.id), gte(videoViews.viewedAt, since)),
    )
    .where(and(eq(videos.visibility, "public"), eq(videos.status, "ready")))
    .groupBy(videos.id, channels.id)
    .orderBy(desc(trendViews), desc(videos.publishedAt))
    .limit(limit);
}

export async function listRelatedVideos(
  videoId: string,
  channelId: string,
  category: string,
  tags: string[],
  limit = 12,
) {
  const safeTags = tags.slice(0, 20);
  const tagBonus =
    safeTags.length > 0
      ? sql`+ (select count(*)::int from unnest(${videos.tags}) as related_tag where related_tag = any(${textArrayParam(safeTags)}))`
      : sql``;

  const score = sql<number>`(
    (case when ${videos.channelId} = ${channelId} then 3 else 0 end)
    + (case when ${videos.category} = ${category} then 1 else 0 end)
    ${tagBonus}
  )`;

  return db
    .select(publicVideoSelect)
    .from(videos)
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(
      and(
        eq(videos.visibility, "public"),
        eq(videos.status, "ready"),
        sql`${videos.id} <> ${videoId}`,
      ),
    )
    .orderBy(desc(score), desc(videos.publishedAt))
    .limit(limit);
}

export type ChannelVideoSort = "latest" | "popular" | "oldest" | "title";

export async function listChannelVideos(
  channelId: string,
  limit = 50,
  sort: ChannelVideoSort = "latest",
  query?: string,
) {
  const orderBy =
    sort === "popular"
      ? [
          desc(
            sql`(select count(*)::int from ${videoViews} where ${videoViews.videoId} = ${videosIdRef})`,
          ),
          desc(videos.publishedAt),
        ]
      : sort === "oldest"
        ? [asc(videos.publishedAt)]
        : sort === "title"
          ? [asc(videos.title)]
          : [desc(videos.publishedAt)];

  const filters = [
    eq(videos.channelId, channelId),
    eq(videos.visibility, "public"),
  ];
  const term = query?.trim();
  if (term) filters.push(ilike(videos.title, `%${term}%`));

  return db
    .select(publicVideoSelect)
    .from(videos)
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(and(...filters))
    .orderBy(...orderBy)
    .limit(limit);
}

export type LibraryStatus = "all" | "ready" | "processing" | "failed";
export type LibrarySort = "newest" | "oldest" | "title" | "views";

/**
 * Creator library listing with optional status filtering, a title/description
 * search and a choice of ordering. Views ordering uses the same correlated
 * subquery pattern as the rest of the analytics queries.
 */
export async function listChannelLibraryVideos(
  channelId: string,
  options: {
    status?: LibraryStatus;
    query?: string;
    sort?: LibrarySort;
  } = {},
) {
  const status = options.status ?? "all";
  const sort = options.sort ?? "newest";
  const query = options.query?.trim();

  const filters = [eq(videos.channelId, channelId)];

  if (status === "ready" || status === "failed") {
    filters.push(eq(videos.status, status));
  } else if (status === "processing") {
    filters.push(inArray(videos.status, ["processing", "uploading"]));
  }

  if (query) {
    const term = `%${query}%`;
    filters.push(or(ilike(videos.title, term), ilike(videos.description, term))!);
  }

  const orderBy =
    sort === "oldest"
      ? [asc(videos.createdAt)]
      : sort === "title"
        ? [asc(videos.title)]
        : sort === "views"
          ? [
              desc(sql`(select count(*)::int from ${videoViews} where ${videoViews.videoId} = ${videosIdRef})`),
              desc(videos.createdAt),
            ]
          : [desc(videos.createdAt)];

  return db
    .select()
    .from(videos)
    .where(and(...filters))
    .orderBy(...orderBy);
}

export async function listSubscriptionFeed(
  userId: string,
  limit = 24,
  query?: string,
) {
  const filters = [eq(videos.visibility, "public"), eq(videos.status, "ready")];
  const term = query?.trim();
  if (term) {
    const pattern = `%${term}%`;
    filters.push(
      or(ilike(videos.title, pattern), ilike(channels.name, pattern))!,
    );
  }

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
    .where(and(...filters))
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

export async function listWatchHistory(
  userId: string,
  limit = 60,
  query?: string,
) {
  const filters = [eq(watchHistory.userId, userId)];
  const term = query?.trim();
  if (term) {
    const pattern = `%${term}%`;
    filters.push(
      or(ilike(videos.title, pattern), ilike(channels.name, pattern))!,
    );
  }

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
    .where(and(...filters))
    .orderBy(desc(watchHistory.watchedAt))
    .limit(limit);
}

/**
 * Returns a map of video id -> resume percentage for the given viewer. Only
 * videos that were started but not finished contribute, so a card can render a
 * progress bar without an extra query per item.
 */
export async function listViewerProgress(userId: string, videoIds: string[]) {
  if (videoIds.length === 0) return new Map<string, number>();

  const rows = await db
    .select({
      videoId: watchHistory.videoId,
      positionSeconds: watchHistory.positionSeconds,
      completed: watchHistory.completed,
      durationSeconds: videos.durationSeconds,
    })
    .from(watchHistory)
    .innerJoin(videos, eq(watchHistory.videoId, videos.id))
    .where(
      and(eq(watchHistory.userId, userId), inArray(watchHistory.videoId, videoIds)),
    );

  const map = new Map<string, number>();
  for (const row of rows) {
    if (row.completed || !row.positionSeconds || !row.durationSeconds) continue;
    const percent = Math.min(100, Math.round((row.positionSeconds / row.durationSeconds) * 100));
    if (percent > 0 && percent < 95) map.set(row.videoId, percent);
  }
  return map;
}

export async function listNotifications(
  userId: string,
  options: { unreadOnly?: boolean; limit?: number } = {},
) {
  const conditions = [eq(notifications.userId, userId)];
  if (options.unreadOnly) conditions.push(isNull(notifications.readAt));
  return db
    .select()
    .from(notifications)
    .where(and(...conditions))
    .orderBy(desc(notifications.createdAt))
    .limit(options.limit ?? 50);
}

export async function countUnreadNotifications(userId: string) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notifications)
    .where(
      and(eq(notifications.userId, userId), isNull(notifications.readAt)),
    );
  return row?.count ?? 0;
}

export async function removeWatchHistoryEntry(userId: string, videoId: string) {
  const deleted = await db
    .delete(watchHistory)
    .where(
      and(eq(watchHistory.userId, userId), eq(watchHistory.videoId, videoId)),
    )
    .returning({ id: watchHistory.id });
  return deleted.length > 0;
}

export async function clearWatchHistory(userId: string) {
  const deleted = await db
    .delete(watchHistory)
    .where(eq(watchHistory.userId, userId))
    .returning({ id: watchHistory.id });
  return deleted.length;
}

export type SearchSort = "relevance" | "newest" | "views";
export type SearchDuration = "short" | "medium" | "long";

export type SearchOptions = {
  limit?: number;
  offset?: number;
  sort?: SearchSort;
  duration?: SearchDuration;
  category?: string;
};

export async function searchVideos(
  query: string,
  options: SearchOptions | number = {},
) {
  const resolved: SearchOptions =
    typeof options === "number" ? { limit: options } : options;
  const limit = resolved.limit ?? 40;
  const offset = resolved.offset ?? 0;
  const sort = resolved.sort ?? "newest";
  const duration = resolved.duration;
  const category = resolved.category;

  const term = `%${query}%`;
  const tagTerm = `%${normalizeTag(query) || query}%`;

  const filters = [
    eq(videos.visibility, "public"),
    eq(videos.status, "ready"),
    or(
      ilike(videos.title, term),
      ilike(videos.description, term),
      ilike(videos.category, term),
      ilike(channels.name, term),
      ilike(channels.handle, term),
      sql`exists (
        select 1 from unnest(${videos.tags}) as search_tag
        where search_tag ilike ${tagTerm}
      )`,
    ),
  ];

  if (duration === "short") {
    filters.push(sql`${videos.durationSeconds} is not null and ${videos.durationSeconds} <= 240`);
  } else if (duration === "medium") {
    filters.push(
      sql`${videos.durationSeconds} > 240 and ${videos.durationSeconds} <= 1200`,
    );
  } else if (duration === "long") {
    filters.push(sql`${videos.durationSeconds} > 1200`);
  }

  if (category) {
    filters.push(eq(videos.category, category));
  }

  const orderBy =
    sort === "views"
      ? [desc(sql`(select count(*)::int from ${videoViews} where ${videoViews.videoId} = ${videosIdRef})`), desc(videos.publishedAt)]
      : sort === "relevance"
        ? [
            sql`case when ${videos.title} ilike ${term} then 0 when ${videos.category} ilike ${term} then 1 else 2 end`,
            desc(videos.publishedAt),
          ]
        : [desc(videos.publishedAt)];

  return db
    .select(publicVideoSelect)
    .from(videos)
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(and(...filters))
    .orderBy(...orderBy)
    .limit(limit)
    .offset(offset);
}

export async function searchChannels(query: string, limit = 6) {
  const term = `%${query}%`;

  return db
    .select({
      id: channels.id,
      name: channels.name,
      handle: channels.handle,
      avatarUrl: channels.avatarUrl,
      description: channels.description,
      subscribers: sql<number>`(
        select count(*)::int from ${subscriptions}
        where ${subscriptions.channelId} = ${channelsIdRef}
      )`,
    })
    .from(channels)
    .where(
      or(
        ilike(channels.name, term),
        ilike(channels.handle, term),
        ilike(channels.description, term),
      ),
    )
    .orderBy(desc(sql`(
      select count(*)::int from ${subscriptions}
      where ${subscriptions.channelId} = ${channelsIdRef}
    )`))
    .limit(limit);
}

export async function searchPlaylists(query: string, limit = 6) {
  const term = `%${query}%`;

  return db
    .select({
      id: playlists.id,
      title: playlists.title,
      description: playlists.description,
      channelName: channels.name,
      channelHandle: channels.handle,
      videos: sql<number>`(
        select count(*)::int from ${playlistVideos}
        where ${playlistVideos.playlistId} = ${playlistsIdRef}
      )`,
      updatedAt: playlists.updatedAt,
    })
    .from(playlists)
    .innerJoin(channels, eq(playlists.channelId, channels.id))
    .where(
      and(
        eq(playlists.visibility, "public"),
        or(
          ilike(playlists.title, term),
          ilike(playlists.description, term),
        ),
      ),
    )
    .orderBy(desc(playlists.updatedAt))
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

export async function countViews(videoId: string) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(videoViews)
    .where(eq(videoViews.videoId, videoId));
  return row?.count ?? 0;
}

// ---------- comments ----------

export type CommentSort = "newest" | "oldest" | "top";

export const COMMENT_PAGE_SIZE = 20;

export type CommentRow = {
  id: string;
  videoId: string;
  parentId: string | null;
  body: string;
  status: "published" | "held" | "removed";
  reportedCount: number;
  likeCount: number;
  viewerLiked: boolean;
  createdAt: Date;
  updatedAt: Date;
  author: { id: string; name: string; image: string | null };
};

/**
 * Held comments are visible only to their author and the channel owner, so the
 * visibility predicate is shared by the page query and the total count.
 */
function commentVisibility(videoId: string, viewerId: string | null, isOwner: boolean) {
  if (isOwner) return eq(comments.videoId, videoId);
  const published = eq(comments.status, "published");
  if (!viewerId) return and(eq(comments.videoId, videoId), published);
  return and(
    eq(comments.videoId, videoId),
    or(published, eq(comments.authorId, viewerId)),
  );
}

function toCommentRow(
  row: {
    id: string;
    videoId: string;
    parentId: string | null;
    body: string;
    status: "published" | "held" | "removed";
    reportedCount: number;
    createdAt: Date;
    updatedAt: Date;
    author: { id: string; name: string; image: string | null };
  },
  engagement: { likeCount: number; viewerLiked: boolean } = {
    likeCount: 0,
    viewerLiked: false,
  },
): CommentRow {
  return {
    id: row.id,
    videoId: row.videoId,
    parentId: row.parentId,
    body: row.body,
    status: row.status,
    reportedCount: row.reportedCount,
    likeCount: engagement.likeCount,
    viewerLiked: engagement.viewerLiked,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    author: {
      id: row.author.id,
      name: row.author.name,
      image: row.author.image,
    },
  };
}

async function commentEngagement(commentIds: string[], viewerId: string | null) {
  if (commentIds.length === 0) {
    return new Map<string, { likeCount: number; viewerLiked: boolean }>();
  }
  const counts = await db
    .select({
      commentId: commentLikes.commentId,
      count: sql<number>`count(*)::int`,
    })
    .from(commentLikes)
    .where(inArray(commentLikes.commentId, commentIds))
    .groupBy(commentLikes.commentId);

  const viewerLiked = new Set<string>();
  if (viewerId) {
    const liked = await db
      .select({ commentId: commentLikes.commentId })
      .from(commentLikes)
      .where(
        and(
          inArray(commentLikes.commentId, commentIds),
          eq(commentLikes.userId, viewerId),
        ),
      );
    for (const row of liked) viewerLiked.add(row.commentId);
  }

  const map = new Map<string, { likeCount: number; viewerLiked: boolean }>();
  for (const id of commentIds) {
    map.set(id, { likeCount: 0, viewerLiked: viewerLiked.has(id) });
  }
  for (const row of counts) {
    const existing = map.get(row.commentId);
    if (existing) existing.likeCount = row.count;
  }
  return map;
}

/**
 * Paginates root comments (newest or oldest first) and attaches every reply for
 * the roots on the current page. Replies always read oldest-first so threads
 * keep a natural conversational order.
 */
export async function listVideoCommentsPage(options: {
  videoId: string;
  viewerId: string | null;
  isOwner: boolean;
  sort?: CommentSort;
  limit?: number;
  offset?: number;
}) {
  const limit = Math.min(Math.max(options.limit ?? COMMENT_PAGE_SIZE, 1), 100);
  const offset = Math.max(options.offset ?? 0, 0);
  const sort: CommentSort =
    options.sort === "oldest"
      ? "oldest"
      : options.sort === "top"
        ? "top"
        : "newest";

  const visibility = commentVisibility(
    options.videoId,
    options.viewerId,
    options.isOwner,
  );
  const rootWhere = and(visibility, isNull(comments.parentId));

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(comments)
    .where(visibility);
  const total = countRow?.count ?? 0;

  const likeCountRef = sql.raw(
    `(select count(*)::int from "${getTableName(commentLikes)}" cl where cl."comment_id" = "${getTableName(comments)}"."id")`,
  );

  const rootRows = await db.query.comments.findMany({
    where: rootWhere,
    with: { author: true },
    orderBy:
      sort === "oldest"
        ? [asc(comments.createdAt)]
        : sort === "top"
          ? [desc(likeCountRef), desc(comments.createdAt)]
          : [desc(comments.createdAt)],
    limit: limit + 1,
    offset,
  });

  const hasMore = rootRows.length > limit;
  const pageRoots = rootRows.slice(0, limit);
  const rootIds = pageRoots.map((row) => row.id);

  const replyRows =
    rootIds.length > 0
      ? await db.query.comments.findMany({
          where: and(visibility, inArray(comments.parentId, rootIds)),
          with: { author: true },
          orderBy: [asc(comments.createdAt)],
        })
      : [];

  const allRows = [...pageRoots, ...replyRows];
  const engagement = await commentEngagement(
    allRows.map((row) => row.id),
    options.viewerId,
  );

  return {
    comments: allRows.map((row) => toCommentRow(row, engagement.get(row.id))),
    total,
    hasMore,
    nextOffset: offset + pageRoots.length,
    sort,
  };
}

export async function countVideoComments(videoId: string) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(comments)
    .where(
      and(
        eq(comments.videoId, videoId),
        eq(comments.status, "published"),
        isNull(comments.parentId),
      ),
    );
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

// ---------- watch later ----------

export async function isSaved(userId: string, videoId: string) {
  const row = await db.query.savedVideos.findFirst({
    where: and(eq(savedVideos.userId, userId), eq(savedVideos.videoId, videoId)),
  });
  return Boolean(row);
}

export async function listSavedVideos(userId: string, query?: string) {
  const filters = [eq(savedVideos.userId, userId)];
  const term = query?.trim();
  if (term) {
    const pattern = `%${term}%`;
    filters.push(
      or(ilike(videos.title, pattern), ilike(channels.name, pattern))!,
    );
  }

  return db
    .select({
      ...publicVideoSelect,
      position: savedVideos.position,
      savedAt: savedVideos.createdAt,
    })
    .from(savedVideos)
    .innerJoin(videos, eq(savedVideos.videoId, videos.id))
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(and(...filters))
    .orderBy(asc(savedVideos.position), desc(savedVideos.createdAt));
}

/**
 * New saves land at the top of Watch later, so they take a position just below
 * the current minimum (or 0 when the list is empty).
 */
export async function nextSavedPosition(userId: string) {
  const [row] = await db
    .select({ position: sql<number | null>`min(${savedVideos.position})::int` })
    .from(savedVideos)
    .where(eq(savedVideos.userId, userId));
  if (row?.position === null || row?.position === undefined) return 0;
  return row.position - 1;
}

/**
 * Moves a saved video one slot up or down, then rewrites every position in the
 * resulting display order so the list stays fully deterministic.
 */
export async function reorderSavedVideo(
  userId: string,
  videoId: string,
  direction: "up" | "down",
) {
  const rows = await db
    .select({ videoId: savedVideos.videoId })
    .from(savedVideos)
    .where(eq(savedVideos.userId, userId))
    .orderBy(asc(savedVideos.position), desc(savedVideos.createdAt));

  const order = rows.map((row) => row.videoId);
  const index = order.indexOf(videoId);
  if (index === -1) return { moved: false as const, reason: "missing" as const };

  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= order.length) {
    return { moved: false as const, reason: "edge" as const };
  }

  [order[index], order[targetIndex]] = [order[targetIndex], order[index]];

  await Promise.all(
    order.map((id, position) =>
      db
        .update(savedVideos)
        .set({ position })
        .where(and(eq(savedVideos.userId, userId), eq(savedVideos.videoId, id))),
    ),
  );

  return { moved: true as const };
}

// ---------- playlists ----------

export async function listChannelPlaylists(
  channelId: string,
  videoId?: string,
  query?: string,
) {
  const filters = [eq(playlists.channelId, channelId)];
  const term = query?.trim();
  if (term) {
    const pattern = `%${term}%`;
    filters.push(
      or(ilike(playlists.title, pattern), ilike(playlists.description, pattern))!,
    );
  }

  const rows = await db
    .select({
      id: playlists.id,
      title: playlists.title,
      description: playlists.description,
      visibility: playlists.visibility,
      createdAt: playlists.createdAt,
      updatedAt: playlists.updatedAt,
      videoCount: sql<number>`(
        select count(*)::int from ${playlistVideos}
        where ${playlistVideos.playlistId} = ${playlistsIdRef}
      )`,
      coverThumbnailUrl: sql<string | null>`(
        select pv_v.thumbnail_url from playlist_videos pv
        join videos pv_v on pv_v.id = pv.video_id
        where pv.playlist_id = ${playlistsIdRef}
        order by pv.position asc, pv.added_at asc
        limit 1
      )`,
      totalDurationSeconds: sql<number>`(
        select coalesce(sum(pv_v.duration_seconds), 0)::int from playlist_videos pv
        join videos pv_v on pv_v.id = pv.video_id
        where pv.playlist_id = ${playlistsIdRef}
      )`,
      containsVideo: videoId
        ? sql<boolean>`exists (
            select 1 from ${playlistVideos}
            where ${playlistVideos.playlistId} = ${playlistsIdRef}
              and ${playlistVideos.videoId} = ${videoId}
          )`
        : sql<boolean>`false`,
    })
    .from(playlists)
    .where(and(...filters))
    .orderBy(desc(playlists.updatedAt));

  return rows;
}

export async function listPublicChannelPlaylists(channelId: string) {
  const rows = await db
    .select({
      id: playlists.id,
      title: playlists.title,
      description: playlists.description,
      visibility: playlists.visibility,
      updatedAt: playlists.updatedAt,
      videoCount: sql<number>`(
        select count(*)::int from ${playlistVideos}
        where ${playlistVideos.playlistId} = ${playlistsIdRef}
      )`,
    })
    .from(playlists)
    .where(
      and(eq(playlists.channelId, channelId), eq(playlists.visibility, "public")),
    )
    .orderBy(desc(playlists.updatedAt));

  return rows;
}

export async function getPlaylist(playlistId: string) {  const row = await db.query.playlists.findFirst({
    where: eq(playlists.id, playlistId),
    with: { channel: true },
  });
  return row ?? null;
}

export async function listPlaylistVideos(playlistId: string) {
  return db
    .select({
      ...publicVideoSelect,
      playlistVideoId: playlistVideos.id,
      position: playlistVideos.position,
      addedAt: playlistVideos.addedAt,
    })
    .from(playlistVideos)
    .innerJoin(videos, eq(playlistVideos.videoId, videos.id))
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(eq(playlistVideos.playlistId, playlistId))
    .orderBy(asc(playlistVideos.position), asc(playlistVideos.addedAt));
}

/**
 * Position of a video inside a playlist plus its neighbours, used to render
 * prev/next navigation on the watch page. Returns null when the video is not
 * part of the playlist. Visibility is enforced by the caller.
 */
export async function getPlaylistContext(
  playlistId: string,
  videoId: string,
  options: { shuffle?: boolean } = {},
) {
  const playlist = await getPlaylist(playlistId);
  if (!playlist) return null;

  const ordered = await listPlaylistVideos(playlistId);
  const items = options.shuffle
    ? shuffleFrom(ordered, playlistId)
    : ordered;
  const index = items.findIndex((item) => item.id === videoId);
  if (index === -1) return null;

  return {
    playlist,
    items,
    index,
    previous: index > 0 ? items[index - 1] : null,
    next: index < items.length - 1 ? items[index + 1] : null,
  };
}

export async function listPublicPlaylistsContaining(videoId: string, limit = 5) {
  return db
    .select({
      id: playlists.id,
      title: playlists.title,
      channelHandle: channels.handle,
      channelName: channels.name,
      videoCount: sql<number>`(
        select count(*)::int from ${playlistVideos}
        where ${playlistVideos.playlistId} = ${playlistsIdRef}
      )`,
    })
    .from(playlistVideos)
    .innerJoin(playlists, eq(playlistVideos.playlistId, playlists.id))
    .innerJoin(channels, eq(playlists.channelId, channels.id))
    .where(
      and(eq(playlistVideos.videoId, videoId), eq(playlists.visibility, "public")),
    )
    .groupBy(playlists.id, playlists.title, channels.handle, channels.name, playlists.updatedAt)
    .orderBy(desc(playlists.updatedAt))
    .limit(limit);
}

export async function isVideoInPlaylist(playlistId: string, videoId: string) {
  const row = await db.query.playlistVideos.findFirst({
    where: and(
      eq(playlistVideos.playlistId, playlistId),
      eq(playlistVideos.videoId, videoId),
    ),
  });
  return Boolean(row);
}

export async function nextPlaylistPosition(playlistId: string) {
  const [row] = await db
    .select({ position: sql<number>`coalesce(max(${playlistVideos.position}), -1)::int` })
    .from(playlistVideos)
    .where(eq(playlistVideos.playlistId, playlistId));
  return (row?.position ?? -1) + 1;
}

/**
 * Moves a playlist video to the top or bottom and rewrites every position in
 * the resulting order, so long playlists can be rearranged without dozens of
 * single-step moves.
 */
export async function movePlaylistVideo(
  playlistId: string,
  videoId: string,
  target: "top" | "bottom",
) {
  const rows = await db
    .select({ id: playlistVideos.id, videoId: playlistVideos.videoId })
    .from(playlistVideos)
    .where(eq(playlistVideos.playlistId, playlistId))
    .orderBy(asc(playlistVideos.position), asc(playlistVideos.addedAt));

  const index = rows.findIndex((row) => row.videoId === videoId);
  if (index === -1) return { moved: false as const, reason: "missing" as const };

  const order = rows.map((row) => row.videoId);
  order.splice(index, 1);
  if (target === "top") order.unshift(videoId);
  else order.push(videoId);

  await Promise.all(
    order.map((id, position) =>
      db
        .update(playlistVideos)
        .set({ position })
        .where(
          and(
            eq(playlistVideos.playlistId, playlistId),
            eq(playlistVideos.videoId, id),
          ),
        ),
    ),
  );

  return { moved: true as const };
}

// ---------- captions ----------

export async function listVideoCaptions(videoId: string) {
  return db
    .select({
      id: videoCaptions.id,
      language: videoCaptions.language,
      label: videoCaptions.label,
      kind: videoCaptions.kind,
      url: videoCaptions.url,
    })
    .from(videoCaptions)
    .where(eq(videoCaptions.videoId, videoId))
    .orderBy(asc(videoCaptions.language));
}

export async function getVideoCaption(videoId: string, language: string) {
  const row = await db.query.videoCaptions.findFirst({
    where: and(
      eq(videoCaptions.videoId, videoId),
      eq(videoCaptions.language, language),
    ),
  });
  return row ?? null;
}

// ---------- studio analytics ----------

export type StudioVideoStats = {
  id: string;
  title: string;
  thumbnailUrl: string | null;
  visibility: string;
  status: string;
  publishedAt: Date | null;
  views: number;
  likes: number;
  dislikes: number;
  comments: number;
  watchSeconds: number;
};

export async function getStudioStats(channelId: string) {
  const rows = await db
    .select({
      id: videos.id,
      title: videos.title,
      thumbnailUrl: videos.thumbnailUrl,
      visibility: videos.visibility,
      status: videos.status,
      publishedAt: videos.publishedAt,
      views: sql<number>`(
        select count(*)::int from ${videoViews}
        where ${videoViews.videoId} = ${videosIdRef}
      )`,
      likes: sql<number>`(
        select count(*)::int from ${videoReactions}
        where ${videoReactions.videoId} = ${videosIdRef}
          and ${videoReactions.kind} = 'like'
      )`,
      dislikes: sql<number>`(
        select count(*)::int from ${videoReactions}
        where ${videoReactions.videoId} = ${videosIdRef}
          and ${videoReactions.kind} = 'dislike'
      )`,
      comments: sql<number>`(
        select count(*)::int from ${comments}
        where ${comments.videoId} = ${videosIdRef}
          and ${comments.status} = 'published'
      )`,
      watchSeconds: sql<number>`coalesce((
        select sum(${watchHistory.positionSeconds})::int from ${watchHistory}
        where ${watchHistory.videoId} = ${videosIdRef}
      ), 0)`,
    })
    .from(videos)
    .where(eq(videos.channelId, channelId))
    .orderBy(desc(videos.createdAt));

  return rows;
}

export async function getStudioExportRows(channelId: string, days: number) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  return db
    .select({
      id: videos.id,
      title: videos.title,
      status: videos.status,
      visibility: videos.visibility,
      format: videos.format,
      category: videos.category,
      publishedAt: videos.publishedAt,
      viewsInRange: sql<number>`(
        select count(*)::int from ${videoViews}
        where ${videoViews.videoId} = ${videosIdRef}
          and ${videoViews.viewedAt} >= ${since}
      )`,
      viewsAllTime: sql<number>`(
        select count(*)::int from ${videoViews}
        where ${videoViews.videoId} = ${videosIdRef}
      )`,
      likes: sql<number>`(
        select count(*)::int from ${videoReactions}
        where ${videoReactions.videoId} = ${videosIdRef}
          and ${videoReactions.kind} = 'like'
      )`,
      dislikes: sql<number>`(
        select count(*)::int from ${videoReactions}
        where ${videoReactions.videoId} = ${videosIdRef}
          and ${videoReactions.kind} = 'dislike'
      )`,
      comments: sql<number>`(
        select count(*)::int from ${comments}
        where ${comments.videoId} = ${videosIdRef}
          and ${comments.status} = 'published'
      )`,
      watchSeconds: sql<number>`coalesce((
        select sum(${watchHistory.positionSeconds})::int from ${watchHistory}
        where ${watchHistory.videoId} = ${videosIdRef}
      ), 0)`,
    })
    .from(videos)
    .where(eq(videos.channelId, channelId))
    .orderBy(desc(videos.createdAt));
}

export async function getVideoAnalytics(videoId: string, channelId: string) {
  const since = new Date();
  since.setDate(since.getDate() - 30);

  const [row] = await db
    .select({
      id: videos.id,
      title: videos.title,
      thumbnailUrl: videos.thumbnailUrl,
      visibility: videos.visibility,
      status: videos.status,
      format: videos.format,
      category: videos.category,
      publishedAt: videos.publishedAt,
      durationSeconds: videos.durationSeconds,
      views: sql<number>`(
        select count(*)::int from ${videoViews}
        where ${videoViews.videoId} = ${videosIdRef}
      )`,
      views30: sql<number>`(
        select count(*)::int from ${videoViews}
        where ${videoViews.videoId} = ${videosIdRef}
          and ${videoViews.viewedAt} >= ${since.toISOString()}
      )`,
      uniqueViewers: sql<number>`(
        select count(distinct ${videoViews.userId})::int from ${videoViews}
        where ${videoViews.videoId} = ${videosIdRef}
          and ${videoViews.userId} is not null
      )`,
      likes: sql<number>`(
        select count(*)::int from ${videoReactions}
        where ${videoReactions.videoId} = ${videosIdRef}
          and ${videoReactions.kind} = 'like'
      )`,
      dislikes: sql<number>`(
        select count(*)::int from ${videoReactions}
        where ${videoReactions.videoId} = ${videosIdRef}
          and ${videoReactions.kind} = 'dislike'
      )`,
      comments: sql<number>`(
        select count(*)::int from ${comments}
        where ${comments.videoId} = ${videosIdRef}
          and ${comments.status} = 'published'
      )`,
      watchSeconds: sql<number>`coalesce((
        select sum(${watchHistory.positionSeconds})::int from ${watchHistory}
        where ${watchHistory.videoId} = ${videosIdRef}
      ), 0)`,
      completions: sql<number>`(
        select count(*)::int from ${watchHistory}
        where ${watchHistory.videoId} = ${videosIdRef}
          and ${watchHistory.completed} = true
      )`,
      historyEntries: sql<number>`(
        select count(*)::int from ${watchHistory}
        where ${watchHistory.videoId} = ${videosIdRef}
      )`,
    })
    .from(videos)
    .where(and(eq(videos.id, videoId), eq(videos.channelId, channelId)))
    .limit(1);

  if (!row) return null;

  const averageViewSeconds =
    row.historyEntries > 0 ? Math.round(row.watchSeconds / row.historyEntries) : 0;
  const completionRate =
    row.historyEntries > 0
      ? Math.round((row.completions / row.historyEntries) * 100)
      : 0;

  return { ...row, averageViewSeconds, completionRate };
}

export async function getVideoViewsOverTime(videoId: string, days = 30) {
  const since = new Date();
  since.setDate(since.getDate() - days);

  return db
    .select({
      day: sql<string>`date_trunc('day', ${videoViews.viewedAt} at time zone 'utc')::date::text`,
      views: sql<number>`count(*)::int`,
    })
    .from(videoViews)
    .where(and(eq(videoViews.videoId, videoId), gte(videoViews.viewedAt, since)))
    .groupBy(
      sql`date_trunc('day', ${videoViews.viewedAt} at time zone 'utc')::date`,
    )
    .orderBy(
      sql`date_trunc('day', ${videoViews.viewedAt} at time zone 'utc')::date`,
    );
}

export async function getViewsOverTime(channelId: string, days = 30) {
  const since = new Date();
  since.setDate(since.getDate() - days);

  return db
    .select({
      day: sql<string>`date_trunc('day', ${videoViews.viewedAt} at time zone 'utc')::date::text`,
      views: sql<number>`count(*)::int`,
    })
    .from(videoViews)
    .innerJoin(videos, eq(videoViews.videoId, videos.id))
    .where(and(eq(videos.channelId, channelId), gte(videoViews.viewedAt, since)))
    .groupBy(
      sql`date_trunc('day', ${videoViews.viewedAt} at time zone 'utc')::date`,
    )
    .orderBy(
      sql`date_trunc('day', ${videoViews.viewedAt} at time zone 'utc')::date`,
    );
}

export async function getVideoTrafficSources(videoId: string, days = 30) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  return db
    .select({
      source: videoViews.source,
      views: sql<number>`count(*)::int`,
    })
    .from(videoViews)
    .where(
      and(eq(videoViews.videoId, videoId), gte(videoViews.viewedAt, since)),
    )
    .groupBy(videoViews.source)
    .orderBy(desc(sql`count(*)`));
}

export async function getChannelTrafficSources(channelId: string, days = 30) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  return db
    .select({
      source: videoViews.source,
      views: sql<number>`count(*)::int`,
    })
    .from(videoViews)
    .innerJoin(videos, eq(videoViews.videoId, videos.id))
    .where(
      and(eq(videos.channelId, channelId), gte(videoViews.viewedAt, since)),
    )
    .groupBy(videoViews.source)
    .orderBy(desc(sql`count(*)`));
}

export async function getVideoCampaigns(videoId: string, days = 30) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  return db
    .select({
      campaign: videoViews.utmSource,
      views: sql<number>`count(*)::int`,
    })
    .from(videoViews)
    .where(
      and(
        eq(videoViews.videoId, videoId),
        gte(videoViews.viewedAt, since),
        isNotNull(videoViews.utmSource),
      ),
    )
    .groupBy(videoViews.utmSource)
    .orderBy(desc(sql`count(*)`));
}

export async function getChannelCampaigns(channelId: string, days = 30) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  return db
    .select({
      campaign: videoViews.utmSource,
      views: sql<number>`count(*)::int`,
    })
    .from(videoViews)
    .innerJoin(videos, eq(videoViews.videoId, videos.id))
    .where(
      and(
        eq(videos.channelId, channelId),
        gte(videoViews.viewedAt, since),
        isNotNull(videoViews.utmSource),
      ),
    )
    .groupBy(videoViews.utmSource)
    .orderBy(desc(sql`count(*)`));
}

export async function getChannelTotals(channelId: string, days?: number) {
  const since = days ? new Date(Date.now() - days * 24 * 60 * 60 * 1000) : null;

  const viewsFilter = since
    ? sql`and ${videoViews.viewedAt} >= ${since.toISOString()}`
    : sql``;
  const watchFilter = since
    ? sql`and ${watchHistory.watchedAt} >= ${since.toISOString()}`
    : sql``;

  const [totals] = await db
    .select({
      videos: sql<number>`(
        select count(*)::int from ${videos} where ${videos.channelId} = ${channelId}
      )`,
      views: sql<number>`(
        select count(*)::int from ${videoViews}
        where ${videoViews.videoId} in (
          select ${videos.id} from ${videos} where ${videos.channelId} = ${channelId}
        ) ${viewsFilter}
      )`,
      subscribers: sql<number>`(
        select count(*)::int from ${subscriptions}
        where ${subscriptions.channelId} = ${channelId}
      )`,
      comments: sql<number>`(
        select count(*)::int from ${comments}
        where ${comments.videoId} in (
          select ${videos.id} from ${videos} where ${videos.channelId} = ${channelId}
        )
          and ${comments.status} = 'published'
      )`,
      watchSeconds: sql<number>`coalesce((
        select sum(${watchHistory.positionSeconds})::int from ${watchHistory}
        where ${watchHistory.videoId} in (
          select ${videos.id} from ${videos} where ${videos.channelId} = ${channelId}
        ) ${watchFilter}
      ), 0)`,
    })
    .from(channels)
    .where(eq(channels.id, channelId))
    .limit(1);

  return {
    videos: totals?.videos ?? 0,
    views: totals?.views ?? 0,
    subscribers: totals?.subscribers ?? 0,
    comments: totals?.comments ?? 0,
    watchSeconds: totals?.watchSeconds ?? 0,
  };
}

// ---------- moderation ----------

export async function listModerationComments(channelId: string, limit = 100) {
  const rows = await db
    .select({
      id: comments.id,
      body: comments.body,
      status: comments.status,
      reportedCount: comments.reportedCount,
      createdAt: comments.createdAt,
      parentId: comments.parentId,
      videoId: comments.videoId,
      videoTitle: videos.title,
      authorId: comments.authorId,
      authorName: authUser.name,
      authorImage: authUser.image,
    })
    .from(comments)
    .innerJoin(videos, eq(comments.videoId, videos.id))
    .innerJoin(authUser, eq(comments.authorId, authUser.id))
    .where(
      and(
        eq(videos.channelId, channelId),
        or(eq(comments.status, "held"), gte(comments.reportedCount, 1)),
      ),
    )
    .orderBy(desc(comments.reportedCount), desc(comments.createdAt))
    .limit(limit);

  return rows;
}

export async function countModerationQueue(channelId: string) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(comments)
    .innerJoin(videos, eq(comments.videoId, videos.id))
    .where(
      and(
        eq(videos.channelId, channelId),
        or(eq(comments.status, "held"), gte(comments.reportedCount, 1)),
      ),
    );

  return row?.count ?? 0;
}

// ---------- series ----------

export async function getSeriesById(seriesId: string) {
  const [row] = await db
    .select({
      id: series.id,
      title: series.title,
      description: series.description,
      channelId: series.channelId,
      channelName: channels.name,
      channelHandle: channels.handle,
      createdAt: series.createdAt,
    })
    .from(series)
    .innerJoin(channels, eq(series.channelId, channels.id))
    .where(eq(series.id, seriesId))
    .limit(1);

  return row ?? null;
}

export async function listSeriesEpisodes(seriesId: string) {
  return db
    .select({
      ...publicVideoSelect,
      seasonNumber: videos.seasonNumber,
      episodeNumber: videos.episodeNumber,
      description: videos.description,
    })
    .from(videos)
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(
      and(
        eq(videos.seriesId, seriesId),
        eq(videos.visibility, "public"),
        eq(videos.status, "ready"),
      ),
    )
    .orderBy(
      asc(videos.seasonNumber),
      asc(videos.episodeNumber),
      asc(videos.publishedAt),
    );
}

export async function listChannelSeries(channelId: string) {
  return db
    .select({
      id: series.id,
      title: series.title,
      description: series.description,
      episodeCount: sql<number>`(
        select count(*)::int from ${videos}
        where ${videos.seriesId} = ${seriesIdRef}
          and ${videos.visibility} = 'public'
          and ${videos.status} = 'ready'
      )`,
      updatedAt: series.updatedAt,
    })
    .from(series)
    .where(eq(series.channelId, channelId))
    .orderBy(desc(series.updatedAt));
}

export async function listPublicChannelSeries(channelId: string) {
  return db
    .select({
      id: series.id,
      title: series.title,
      description: series.description,
      episodeCount: sql<number>`(
        select count(*)::int from ${videos}
        where ${videos.seriesId} = ${seriesIdRef}
          and ${videos.visibility} = 'public'
          and ${videos.status} = 'ready'
      )`,
      updatedAt: series.updatedAt,
    })
    .from(series)
    .where(eq(series.channelId, channelId))
    .orderBy(desc(series.updatedAt));
}

export async function getSeriesContext(videoId: string) {
  const video = await db.query.videos.findFirst({
    where: eq(videos.id, videoId),
    columns: {
      id: true,
      seriesId: true,
      seasonNumber: true,
      episodeNumber: true,
      channelId: true,
    },
  });
  if (!video?.seriesId) return null;

  const seriesRow = await getSeriesById(video.seriesId);
  if (!seriesRow) return null;

  const episodes = await listSeriesEpisodes(video.seriesId);
  const index = episodes.findIndex((episode) => episode.id === video.id);
  const next = index >= 0 ? episodes[index + 1] ?? null : null;
  const previous = index > 0 ? episodes[index - 1] : null;

  return { series: seriesRow, episodes, index, next, previous };
}

// ---------- discovery ----------

export async function listAllPublicVideos(limit = 1000) {
  return db
    .select({
      id: videos.id,
      publishedAt: videos.publishedAt,
      channelHandle: channels.handle,
    })
    .from(videos)
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(and(eq(videos.visibility, "public"), eq(videos.status, "ready")))
    .orderBy(desc(videos.publishedAt))
    .limit(limit);
}

export async function listAllPublicChannels(limit = 1000) {
  return db
    .select({ handle: channels.handle, updatedAt: channels.updatedAt })
    .from(channels)
    .orderBy(desc(channels.updatedAt))
    .limit(limit);
}

export async function listAllPublicPlaylists(limit = 1000) {
  return db
    .select({ id: playlists.id, updatedAt: playlists.updatedAt })
    .from(playlists)
    .where(eq(playlists.visibility, "public"))
    .orderBy(desc(playlists.updatedAt))
    .limit(limit);
}

/**
 * Series are only worth indexing when they have at least one public, ready
 * episode; an empty series page has nothing for a crawler to read.
 */
export async function listAllPublicSeries(limit = 1000) {
  return db
    .select({
      id: series.id,
      updatedAt: sql<Date>`max(${series.updatedAt})`,
    })
    .from(series)
    .innerJoin(videos, eq(videos.seriesId, series.id))
    .where(and(eq(videos.visibility, "public"), eq(videos.status, "ready")))
    .groupBy(series.id)
    .orderBy(desc(sql`max(${series.updatedAt})`))
    .limit(limit);
}

export async function listFeedVideos(limit = 40) {
  return db
    .select({
      id: videos.id,
      title: videos.title,
      description: videos.description,
      publishedAt: videos.publishedAt,
      channelName: channels.name,
      channelHandle: channels.handle,
    })
    .from(videos)
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(and(eq(videos.visibility, "public"), eq(videos.status, "ready")))
    .orderBy(desc(videos.publishedAt))
    .limit(limit);
}

export async function listChannelFeedVideos(channelId: string, limit = 40) {
  return db
    .select({
      id: videos.id,
      title: videos.title,
      description: videos.description,
      publishedAt: videos.publishedAt,
      channelName: channels.name,
      channelHandle: channels.handle,
    })
    .from(videos)
    .innerJoin(channels, eq(videos.channelId, channels.id))
    .where(
      and(
        eq(videos.channelId, channelId),
        eq(videos.visibility, "public"),
        eq(videos.status, "ready"),
      ),
    )
    .orderBy(desc(videos.publishedAt))
    .limit(limit);
}

export type SearchSuggestion = {
  label: string;
  kind: "video" | "channel";
  handle?: string;
};

/**
 * Lightweight autocomplete for the search box: video titles and channel names
 * that match the query prefix/substring. Kept intentionally small so it can be
 * called on every keystroke.
 */
export async function searchSuggestions(
  query: string,
  limit = 8,
): Promise<SearchSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const term = `%${trimmed}%`;

  const [videoRows, channelRows] = await Promise.all([
    db
      .select({ title: videos.title })
      .from(videos)
      .where(
        and(
          eq(videos.visibility, "public"),
          eq(videos.status, "ready"),
          ilike(videos.title, term),
        ),
      )
      .orderBy(desc(videos.publishedAt))
      .limit(limit),
    db
      .select({ name: channels.name, handle: channels.handle })
      .from(channels)
      .where(or(ilike(channels.name, term), ilike(channels.handle, term)))
      .limit(4),
  ]);

  const suggestions: SearchSuggestion[] = [];
  const seen = new Set<string>();
  for (const row of channelRows) {
    const key = row.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    suggestions.push({ label: row.name, kind: "channel", handle: row.handle });
  }
  for (const row of videoRows) {
    const key = row.title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    suggestions.push({ label: row.title, kind: "video" });
  }

  return suggestions.slice(0, limit);
}

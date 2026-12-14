import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { user as authUser } from "./auth-schema";

export const videoVisibility = pgEnum("video_visibility", [
  "private",
  "unlisted",
  "public",
]);

export const videoStatus = pgEnum("video_status", [
  "uploading",
  "processing",
  "ready",
  "failed",
]);

export const videoProvider = pgEnum("video_provider", [
  "cloudflare_stream",
  "local",
]);

export const videoAssetKind = pgEnum("video_asset_kind", [
  "rendition",
  "thumbnail",
  "audio",
  "waveform",
]);

export const reactionKind = pgEnum("reaction_kind", ["like", "dislike"]);

export const notificationKind = pgEnum("notification_kind", [
  "new_video",
  "comment",
  "reply",
  "comment_like",
]);

export const videoCaptionKind = pgEnum("caption_kind", ["manual", "auto"]);

export const videoFormat = pgEnum("video_format", ["long", "short"]);

export const commentStatus = pgEnum("comment_status", [
  "published",
  "held",
  "removed",
]);

export const channels = pgTable(
  "channels",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    handle: text("handle").notNull(),
    description: text("description").notNull().default(""),
    avatarUrl: text("avatar_url"),
    bannerUrl: text("banner_url"),
    commentHold: boolean("comment_hold").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("channels_user_id_unique").on(table.userId),
    uniqueIndex("channels_handle_unique").on(table.handle),
  ],
);


export const series = pgTable(
  "series",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("series_channel_id_idx").on(table.channelId),
    uniqueIndex("series_channel_title_unique").on(table.channelId, table.title),
  ],
);

export const videos = pgTable(
  "videos",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("Untitled video"),
    description: text("description").notNull().default(""),
    category: text("category").notNull().default("general"),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    format: videoFormat("format").notNull().default("long"),
    seriesId: text("series_id").references(() => series.id, {
      onDelete: "set null",
    }),
    seasonNumber: integer("season_number"),
    episodeNumber: integer("episode_number"),
    visibility: videoVisibility("visibility").notNull().default("private"),
    status: videoStatus("status").notNull().default("uploading"),
    provider: videoProvider("provider").notNull().default("cloudflare_stream"),
    sourceUid: text("source_uid"),
    playbackUrl: text("playback_url"),
    thumbnailUrl: text("thumbnail_url"),
    durationSeconds: integer("duration_seconds"),
    originalFileName: text("original_file_name"),
    originalSizeBytes: bigint("original_size_bytes", { mode: "number" }),
    errorMessage: text("error_message"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("videos_source_uid_idx").on(table.sourceUid),
    index("videos_category_idx").on(table.category),
    index("videos_published_at_idx").on(table.publishedAt),
    index("videos_tags_idx").using("gin", table.tags),
    index("videos_series_id_idx").on(table.seriesId),
    index("videos_feed_idx").on(
      table.visibility,
      table.status,
      table.format,
      table.publishedAt,
    ),
    index("videos_channel_public_idx").on(
      table.channelId,
      table.visibility,
      table.status,
      table.publishedAt,
    ),
  ],
);

export const videoAssets = pgTable(
  "video_assets",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    kind: videoAssetKind("kind").notNull(),
    url: text("url").notNull(),
    width: integer("width"),
    height: integer("height"),
    bitrate: integer("bitrate"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("video_assets_video_id_idx").on(table.videoId)],
);

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    subscriberId: text("subscriber_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("subscriptions_subscriber_channel_unique").on(
      table.subscriberId,
      table.channelId,
    ),
    index("subscriptions_channel_id_idx").on(table.channelId),
  ],
);

export const comments = pgTable(
  "comments",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    parentId: text("parent_id"),
    body: text("body").notNull(),
    status: commentStatus("status").notNull().default("published"),
    reportedCount: integer("reported_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("comments_parent_id_idx").on(table.parentId),
    index("comments_video_status_idx").on(table.videoId, table.status),
    index("comments_status_idx").on(table.status),
    index("comments_video_created_idx").on(table.videoId, table.createdAt),
  ],
);

export const commentReports = pgTable(
  "comment_reports",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    commentId: text("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    reason: text("reason").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("comment_reports_comment_reporter_unique").on(
      table.commentId,
      table.reporterId,
    ),
    index("comment_reports_comment_id_idx").on(table.commentId),
  ],
);

export const commentLikes = pgTable(
  "comment_likes",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    commentId: text("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("comment_likes_comment_user_unique").on(
      table.commentId,
      table.userId,
    ),
    index("comment_likes_comment_id_idx").on(table.commentId),
  ],
);

export const videoReactions = pgTable(
  "video_reactions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    kind: reactionKind("kind").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("video_reactions_video_user_unique").on(table.videoId, table.userId),
  ],
);

export const watchHistory = pgTable(
  "watch_history",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    positionSeconds: integer("position_seconds").notNull().default(0),
    completed: boolean("completed").notNull().default(false),
    watchedAt: timestamp("watched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("watch_history_user_video_unique").on(table.userId, table.videoId),
    index("watch_history_user_id_idx").on(table.userId),
    index("watch_history_video_id_idx").on(table.videoId),
    index("watch_history_watched_at_idx").on(table.watchedAt),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    kind: notificationKind("kind").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    href: text("href").notNull(),
    actorName: text("actor_name"),
    sourceCommentId: text("source_comment_id").references(() => comments.id, {
      onDelete: "cascade",
    }),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("notifications_user_id_idx").on(table.userId),
    index("notifications_user_created_idx").on(table.userId, table.createdAt),
    index("notifications_user_read_idx").on(table.userId, table.readAt),
    uniqueIndex("notifications_user_source_comment_unique").on(
      table.userId,
      table.sourceCommentId,
    ),
  ],
);

export const notificationPreferences = pgTable("notification_preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => authUser.id, { onDelete: "cascade" }),
  newVideo: boolean("new_video").notNull().default(true),
  comments: boolean("comments").notNull().default(true),
  replies: boolean("replies").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const videoViews = pgTable(
  "video_views",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => authUser.id, { onDelete: "cascade" }),
    viewerKey: text("viewer_key").notNull(),
    source: text("source").notNull().default("direct"),
    sourceHost: text("source_host"),
    utmSource: text("utm_source"),
    viewedAt: timestamp("viewed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("video_views_user_id_idx").on(table.userId),
    index("video_views_video_viewed_idx").on(table.videoId, table.viewedAt),
    index("video_views_video_source_idx").on(table.videoId, table.source),
    index("video_views_viewed_at_idx").on(table.viewedAt),
    uniqueIndex("video_views_video_viewer_unique").on(table.videoId, table.viewerKey),
  ],
);

export const savedVideos = pgTable(
  "saved_videos",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("saved_videos_user_video_unique").on(table.userId, table.videoId),
    index("saved_videos_user_id_idx").on(table.userId),
  ],
);

export const playlists = pgTable(
  "playlists",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("Untitled playlist"),
    description: text("description").notNull().default(""),
    visibility: videoVisibility("visibility").notNull().default("public"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("playlists_channel_id_idx").on(table.channelId),
  ],
);

export const playlistVideos = pgTable(
  "playlist_videos",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    playlistId: text("playlist_id")
      .notNull()
      .references(() => playlists.id, { onDelete: "cascade" }),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    addedAt: timestamp("added_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("playlist_videos_playlist_video_unique").on(
      table.playlistId,
      table.videoId,
    ),
    index("playlist_videos_playlist_id_idx").on(table.playlistId),
  ],
);

export const videoCaptions = pgTable(
  "video_captions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    language: text("language").notNull().default("en"),
    label: text("label").notNull().default("English"),
    kind: videoCaptionKind("caption_kind").notNull().default("manual"),
    url: text("url").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("video_captions_video_language_unique").on(
      table.videoId,
      table.language,
    ),
    index("video_captions_video_id_idx").on(table.videoId),
  ],
);

export const channelsRelations = relations(channels, ({ one, many }) => ({
  owner: one(authUser, {
    fields: [channels.userId],
    references: [authUser.id],
  }),
  videos: many(videos),
  subscribers: many(subscriptions),
  playlists: many(playlists),
  series: many(series),
}));

export const videosRelations = relations(videos, ({ one, many }) => ({
  channel: one(channels, {
    fields: [videos.channelId],
    references: [channels.id],
  }),
  series: one(series, {
    fields: [videos.seriesId],
    references: [series.id],
  }),
  assets: many(videoAssets),
  comments: many(comments),
  reactions: many(videoReactions),
  views: many(videoViews),
  savedBy: many(savedVideos),
  captions: many(videoCaptions),
  playlists: many(playlistVideos),
}));

export const seriesRelations = relations(series, ({ one, many }) => ({
  channel: one(channels, {
    fields: [series.channelId],
    references: [channels.id],
  }),
  episodes: many(videos),
}));

export const videoAssetsRelations = relations(videoAssets, ({ one }) => ({
  video: one(videos, {
    fields: [videoAssets.videoId],
    references: [videos.id],
  }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  subscriber: one(authUser, {
    fields: [subscriptions.subscriberId],
    references: [authUser.id],
  }),
  channel: one(channels, {
    fields: [subscriptions.channelId],
    references: [channels.id],
  }),
}));

export const commentReportsRelations = relations(commentReports, ({ one }) => ({
  comment: one(comments, {
    fields: [commentReports.commentId],
    references: [comments.id],
  }),
  reporter: one(authUser, {
    fields: [commentReports.reporterId],
    references: [authUser.id],
  }),
}));

export const commentsRelations = relations(comments, ({ one, many }) => ({
  video: one(videos, {
    fields: [comments.videoId],
    references: [videos.id],
  }),
  author: one(authUser, {
    fields: [comments.authorId],
    references: [authUser.id],
  }),
  parent: one(comments, {
    fields: [comments.parentId],
    references: [comments.id],
    relationName: "commentReplies",
  }),
  replies: many(comments, { relationName: "commentReplies" }),
  reports: many(commentReports),
  likes: many(commentLikes),
}));

export const commentLikesRelations = relations(commentLikes, ({ one }) => ({
  comment: one(comments, {
    fields: [commentLikes.commentId],
    references: [comments.id],
  }),
  user: one(authUser, {
    fields: [commentLikes.userId],
    references: [authUser.id],
  }),
}));

export const videoReactionsRelations = relations(videoReactions, ({ one }) => ({
  video: one(videos, {
    fields: [videoReactions.videoId],
    references: [videos.id],
  }),
  user: one(authUser, {
    fields: [videoReactions.userId],
    references: [authUser.id],
  }),
}));

export const watchHistoryRelations = relations(watchHistory, ({ one }) => ({
  user: one(authUser, {
    fields: [watchHistory.userId],
    references: [authUser.id],
  }),
  video: one(videos, {
    fields: [watchHistory.videoId],
    references: [videos.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(authUser, {
    fields: [notifications.userId],
    references: [authUser.id],
  }),
}));

export const videoViewsRelations = relations(videoViews, ({ one }) => ({
  video: one(videos, {
    fields: [videoViews.videoId],
    references: [videos.id],
  }),
  user: one(authUser, {
    fields: [videoViews.userId],
    references: [authUser.id],
  }),
}));

export const savedVideosRelations = relations(savedVideos, ({ one }) => ({
  user: one(authUser, {
    fields: [savedVideos.userId],
    references: [authUser.id],
  }),
  video: one(videos, {
    fields: [savedVideos.videoId],
    references: [videos.id],
  }),
}));

export const playlistsRelations = relations(playlists, ({ one, many }) => ({
  channel: one(channels, {
    fields: [playlists.channelId],
    references: [channels.id],
  }),
  items: many(playlistVideos),
}));

export const playlistVideosRelations = relations(playlistVideos, ({ one }) => ({
  playlist: one(playlists, {
    fields: [playlistVideos.playlistId],
    references: [playlists.id],
  }),
  video: one(videos, {
    fields: [playlistVideos.videoId],
    references: [videos.id],
  }),
}));

export const videoCaptionsRelations = relations(videoCaptions, ({ one }) => ({
  video: one(videos, {
    fields: [videoCaptions.videoId],
    references: [videos.id],
  }),
}));

export type Channel = typeof channels.$inferSelect;
export type NewChannel = typeof channels.$inferInsert;
export type Video = typeof videos.$inferSelect;
export type NewVideo = typeof videos.$inferInsert;
export type VideoAsset = typeof videoAssets.$inferSelect;
export type NewVideoAsset = typeof videoAssets.$inferInsert;
export type Subscription = typeof subscriptions.$inferSelect;
export type Comment = typeof comments.$inferSelect;
export type CommentLike = typeof commentLikes.$inferSelect;
export type VideoReaction = typeof videoReactions.$inferSelect;
export type WatchHistoryEntry = typeof watchHistory.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type VideoView = typeof videoViews.$inferSelect;
export type SavedVideo = typeof savedVideos.$inferSelect;
export type Playlist = typeof playlists.$inferSelect;
export type NewPlaylist = typeof playlists.$inferInsert;
export type PlaylistVideo = typeof playlistVideos.$inferSelect;
export type VideoCaption = typeof videoCaptions.$inferSelect;

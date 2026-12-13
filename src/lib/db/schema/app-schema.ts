import { relations } from "drizzle-orm";
import {
  bigint,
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
    index("videos_channel_id_idx").on(table.channelId),
    index("videos_source_uid_idx").on(table.sourceUid),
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

export const channelsRelations = relations(channels, ({ one, many }) => ({
  owner: one(authUser, {
    fields: [channels.userId],
    references: [authUser.id],
  }),
  videos: many(videos),
}));

export const videosRelations = relations(videos, ({ one, many }) => ({
  channel: one(channels, {
    fields: [videos.channelId],
    references: [channels.id],
  }),
  assets: many(videoAssets),
}));

export const videoAssetsRelations = relations(videoAssets, ({ one }) => ({
  video: one(videos, {
    fields: [videoAssets.videoId],
    references: [videos.id],
  }),
}));

export type Channel = typeof channels.$inferSelect;
export type NewChannel = typeof channels.$inferInsert;
export type Video = typeof videos.$inferSelect;
export type NewVideo = typeof videos.$inferInsert;
export type VideoAsset = typeof videoAssets.$inferSelect;
export type NewVideoAsset = typeof videoAssets.$inferInsert;

CREATE TYPE "public"."caption_kind" AS ENUM('manual', 'auto');--> statement-breakpoint
CREATE TABLE "playlist_videos" (
	"id" text PRIMARY KEY NOT NULL,
	"playlist_id" text NOT NULL,
	"video_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "playlists" (
	"id" text PRIMARY KEY NOT NULL,
	"channel_id" text NOT NULL,
	"title" text DEFAULT 'Untitled playlist' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"visibility" "video_visibility" DEFAULT 'public' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "video_captions" (
	"id" text PRIMARY KEY NOT NULL,
	"video_id" text NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"label" text DEFAULT 'English' NOT NULL,
	"caption_kind" "caption_kind" DEFAULT 'manual' NOT NULL,
	"url" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "playlist_videos" ADD CONSTRAINT "playlist_videos_playlist_id_playlists_id_fk" FOREIGN KEY ("playlist_id") REFERENCES "public"."playlists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "playlist_videos" ADD CONSTRAINT "playlist_videos_video_id_videos_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."videos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "playlists" ADD CONSTRAINT "playlists_channel_id_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_captions" ADD CONSTRAINT "video_captions_video_id_videos_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."videos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "playlist_videos_playlist_video_unique" ON "playlist_videos" USING btree ("playlist_id","video_id");--> statement-breakpoint
CREATE INDEX "playlist_videos_playlist_id_idx" ON "playlist_videos" USING btree ("playlist_id");--> statement-breakpoint
CREATE INDEX "playlists_channel_id_idx" ON "playlists" USING btree ("channel_id");--> statement-breakpoint
CREATE UNIQUE INDEX "video_captions_video_language_unique" ON "video_captions" USING btree ("video_id","language");--> statement-breakpoint
CREATE INDEX "video_captions_video_id_idx" ON "video_captions" USING btree ("video_id");
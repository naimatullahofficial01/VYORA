ALTER TABLE "video_views" ADD COLUMN "source" text DEFAULT 'direct' NOT NULL;--> statement-breakpoint
ALTER TABLE "video_views" ADD COLUMN "source_host" text;--> statement-breakpoint
ALTER TABLE "video_views" ADD COLUMN "utm_source" text;--> statement-breakpoint
CREATE INDEX "video_views_video_source_idx" ON "video_views" USING btree ("video_id","source");
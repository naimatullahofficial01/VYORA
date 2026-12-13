ALTER TABLE "video_views" ADD COLUMN "viewer_key" text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE "video_views" SET "viewer_key" = "id" WHERE "viewer_key" = '';--> statement-breakpoint
ALTER TABLE "video_views" ALTER COLUMN "viewer_key" DROP DEFAULT;--> statement-breakpoint
DELETE FROM "video_views" WHERE "video_id" IS NULL OR "video_id" = '';--> statement-breakpoint
CREATE UNIQUE INDEX "video_views_video_viewer_unique" ON "video_views" USING btree ("video_id","viewer_key");

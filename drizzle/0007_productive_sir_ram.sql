CREATE TYPE "public"."video_format" AS ENUM('long', 'short');--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "format" "video_format" DEFAULT 'long' NOT NULL;
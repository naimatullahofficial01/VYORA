CREATE TABLE "series" (
	"id" text PRIMARY KEY NOT NULL,
	"channel_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "series_id" text;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "season_number" integer;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "episode_number" integer;--> statement-breakpoint
ALTER TABLE "series" ADD CONSTRAINT "series_channel_id_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "series_channel_id_idx" ON "series" USING btree ("channel_id");--> statement-breakpoint
CREATE UNIQUE INDEX "series_channel_title_unique" ON "series" USING btree ("channel_id","title");--> statement-breakpoint
ALTER TABLE "videos" ADD CONSTRAINT "videos_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "videos_series_id_idx" ON "videos" USING btree ("series_id");
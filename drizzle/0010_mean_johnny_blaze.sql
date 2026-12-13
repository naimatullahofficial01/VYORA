CREATE INDEX "comments_video_created_idx" ON "comments" USING btree ("video_id","created_at");--> statement-breakpoint
CREATE INDEX "notifications_user_created_idx" ON "notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "notifications_user_read_idx" ON "notifications" USING btree ("user_id","read_at");--> statement-breakpoint
CREATE INDEX "video_views_video_viewed_idx" ON "video_views" USING btree ("video_id","viewed_at");--> statement-breakpoint
CREATE INDEX "video_views_viewed_at_idx" ON "video_views" USING btree ("viewed_at");--> statement-breakpoint
CREATE INDEX "videos_feed_idx" ON "videos" USING btree ("visibility","status","format","published_at");--> statement-breakpoint
CREATE INDEX "videos_channel_public_idx" ON "videos" USING btree ("channel_id","visibility","status","published_at");--> statement-breakpoint
CREATE INDEX "watch_history_video_id_idx" ON "watch_history" USING btree ("video_id");--> statement-breakpoint
CREATE INDEX "watch_history_watched_at_idx" ON "watch_history" USING btree ("watched_at");
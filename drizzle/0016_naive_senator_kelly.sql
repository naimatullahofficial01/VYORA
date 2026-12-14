ALTER TYPE "public"."notification_kind" ADD VALUE 'comment_like';--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "source_comment_id" text;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_source_comment_id_comments_id_fk" FOREIGN KEY ("source_comment_id") REFERENCES "public"."comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_user_source_comment_unique" ON "notifications" USING btree ("user_id","source_comment_id");
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { ShieldCheck } from "lucide-react";
import { ModerationQueue } from "@/components/moderation-queue";
import { Button } from "@/components/ui/button";
import { auth } from "@/lib/auth";
import { getOrCreateChannel } from "@/lib/channels";
import { listModerationComments } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Moderation",
};

export default async function ModerationPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/sign-in?redirectTo=/studio/moderation");
  }

  const channel = await getOrCreateChannel(session.user.id, session.user.name);
  const rows = await listModerationComments(channel.id);

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <ShieldCheck className="size-6" />
            Moderation
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {rows.length} comment{rows.length === 1 ? "" : "s"} awaiting review
            {channel.commentHold ? " · comments are held for review" : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/settings/channel">Comment settings</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/studio">Back to Studio</Link>
          </Button>
        </div>
      </div>

      <div className="mt-6">
        <ModerationQueue
          initialComments={rows.map((row) => ({
            id: row.id,
            body: row.body,
            status: row.status,
            reportedCount: row.reportedCount,
            createdAt: row.createdAt.toISOString(),
            videoId: row.videoId,
            videoTitle: row.videoTitle,
            authorName: row.authorName,
          }))}
        />
      </div>
    </main>
  );
}

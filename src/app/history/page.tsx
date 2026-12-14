import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { History } from "lucide-react";
import { VideoCard } from "@/components/video-card";
import {
  ClearHistoryButton,
  RemoveHistoryEntryButton,
} from "@/components/history-actions";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { auth } from "@/lib/auth";
import { listWatchHistory } from "@/lib/queries";

export const metadata: Metadata = {
  title: "History",
};

export default async function HistoryPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/sign-in?redirectTo=/history");
  }

  const entries = await listWatchHistory(session.user.id);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Watch history</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Everything you have watched on VYORA.
          </p>
        </div>
        <ClearHistoryButton disabled={entries.length === 0} />
      </div>

      {entries.length === 0 ? (
        <Empty className="mt-8 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <History className="size-6" />
            </EmptyMedia>
            <EmptyTitle>No watch history yet</EmptyTitle>
            <EmptyDescription>
              Videos you watch will show up here so you can pick up where you
              left off.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild size="sm">
              <Link href="/">Browse videos</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((entry) => (
            <VideoCard
              key={entry.id}
              video={{
                id: entry.id,
                title: entry.title,
                thumbnailUrl: entry.thumbnailUrl,
                durationSeconds: entry.durationSeconds,
                publishedAt: entry.publishedAt,
                channelName: entry.channelName,
                channelHandle: entry.channelHandle,
                viewCount: entry.viewCount,
                progressPercent:
                  !entry.completed && entry.positionSeconds && entry.durationSeconds
                    ? Math.min(
                        100,
                        Math.round(
                          (entry.positionSeconds / entry.durationSeconds) * 100,
                        ),
                      )
                    : undefined,
              }}
              action={
                <RemoveHistoryEntryButton videoId={entry.id} title={entry.title} />
              }
            />
          ))}
        </div>
      )}
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { Bookmark } from "lucide-react";
import { VideoCard } from "@/components/video-card";
import { SavedCardActions } from "@/components/saved-card-actions";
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
import { listSavedVideos, listViewerProgress } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Watch later",
};

export default async function SavedPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/sign-in?redirectTo=/saved");
  }

  const videos = await listSavedVideos(session.user.id);
  const progress = await listViewerProgress(
    session.user.id,
    videos.map((video) => video.id),
  );

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Watch later</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Videos you saved to watch later on VYORA.
      </p>

      {videos.length === 0 ? (
        <Empty className="mt-8 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Bookmark className="size-6" />
            </EmptyMedia>
            <EmptyTitle>Nothing saved yet</EmptyTitle>
            <EmptyDescription>
              Use the Save button on any video to keep it here for later.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild size="sm">
              <Link href="/">Browse videos</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {videos.map((video, index) => (
            <VideoCard
              key={video.id}
              video={{ ...video, progressPercent: progress.get(video.id) }}
              action={
                <SavedCardActions
                  videoId={video.id}
                  title={video.title}
                  canMoveUp={index > 0}
                  canMoveDown={index < videos.length - 1}
                />
              }
            />
          ))}
        </div>
      )}
    </main>
  );
}

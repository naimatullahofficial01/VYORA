import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { ChevronLeft } from "lucide-react";
import { VideoEditForm } from "@/components/video-edit-form";
import { Button } from "@/components/ui/button";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { videos } from "@/lib/db/schema/app-schema";
import { listChannelSeries } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Edit video",
};

export default async function EditVideoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect(`/auth/sign-in?redirectTo=/library/${id}/edit`);
  }

  const video = await db.query.videos.findFirst({
    where: eq(videos.id, id),
    with: { channel: true },
  });
  if (!video || video.channel.userId !== session.user.id) notFound();

  const seriesRows = await listChannelSeries(video.channelId);

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8">
      <Button asChild variant="ghost" size="sm" className="mb-4 -ml-2 gap-1">
        <Link href="/library">
          <ChevronLeft className="size-4" />
          Library
        </Link>
      </Button>

      <h1 className="text-2xl font-semibold tracking-tight">Edit video</h1>
      <p className="mt-1 text-sm text-muted-foreground">{video.title}</p>

      <div className="mt-8">
        <VideoEditForm
          video={{
            id: video.id,
            title: video.title,
            description: video.description,
            visibility: video.visibility,
            category: video.category,
            tags: video.tags,
            seriesId: video.seriesId,
            seasonNumber: video.seasonNumber,
            episodeNumber: video.episodeNumber,
          }}
          seriesOptions={seriesRows.map((row) => ({ id: row.id, title: row.title }))}
        />
      </div>
    </main>
  );
}
import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { AlertTriangle, Captions, CheckCircle2, Clock, Pencil, Upload, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Badge } from "@/components/ui/badge";
import { RetryProcessingButton } from "@/components/retry-processing-button";
import { auth } from "@/lib/auth";
import { getOrCreateChannel } from "@/lib/channels";
import { db } from "@/lib/db";
import { videos } from "@/lib/db/schema/app-schema";

export const metadata = {
  title: "Library",
};

export default async function LibraryPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/sign-in?redirectTo=/library");
  }

  const channel = await getOrCreateChannel(session.user.id, session.user.name);
  const rows = await db
    .select()
    .from(videos)
    .where(eq(videos.channelId, channel.id))
    .orderBy(desc(videos.createdAt));

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Your videos</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            @{channel.handle}
          </p>
        </div>
        <Button asChild size="sm" className="gap-1.5">
          <Link href="/upload">
            <Upload className="size-4" />
            Upload video
          </Link>
        </Button>
      </div>

      {rows.length === 0 ? (
        <Empty className="mt-8 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Video className="size-6" />
            </EmptyMedia>
            <EmptyTitle>No videos yet</EmptyTitle>
            <EmptyDescription>
              Upload your first video and it will show up here.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild size="sm">
              <Link href="/upload">Upload video</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((video) => (
            <Card key={video.id} className="overflow-hidden pt-0">
              <Link href={`/watch/${video.id}`} className="block">
                <div className="relative aspect-video w-full bg-muted">
                  {video.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center text-muted-foreground">
                      <Video className="size-8" />
                    </div>
                  )}
                </div>
              </Link>
              <CardContent className="p-4">
                <Link
                  href={`/watch/${video.id}`}
                  className="line-clamp-2 text-sm font-medium hover:underline"
                >
                  {video.title}
                </Link>
                <div className="mt-2 flex items-center gap-2">
                  <StatusBadge status={video.status} />
                  <Badge variant="secondary" className="capitalize">
                    {video.visibility}
                  </Badge>
                </div>
                {video.errorMessage ? (
                  <p className="mt-2 text-xs text-destructive">
                    {video.errorMessage}
                  </p>
                ) : null}
                {video.status === "failed" && video.provider === "local" ? (
                  <div className="mt-2">
                    <RetryProcessingButton videoId={video.id} />
                  </div>
                ) : null}
                <div className="mt-3 flex items-center gap-1">
                  <Button asChild variant="ghost" size="sm" className="-ml-2 gap-1.5">
                    <Link href={`/library/${video.id}/edit`}>
                      <Pencil className="size-4" />
                      Edit
                    </Link>
                  </Button>
                  <Button asChild variant="ghost" size="sm" className="gap-1.5">
                    <Link href={`/library/${video.id}/captions`}>
                      <Captions className="size-4" />
                      Captions
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}

function StatusBadge({ status }: { status: string }) {
  if (status === "ready") {
    return (
      <Badge variant="secondary" className="gap-1">
        <CheckCircle2 className="size-3" />
        Ready
      </Badge>
    );
  }
  if (status === "failed") {
    return (
      <Badge variant="destructive" className="gap-1">
        <AlertTriangle className="size-3" />
        Failed
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="gap-1">
      <Clock className="size-3" />
      {status === "uploading" ? "Uploading" : "Processing"}
    </Badge>
  );
}

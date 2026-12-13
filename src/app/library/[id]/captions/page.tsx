import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { ChevronLeft } from "lucide-react";
import { CaptionManager } from "@/components/caption-manager";
import { Button } from "@/components/ui/button";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { videos } from "@/lib/db/schema/app-schema";
import { listVideoCaptions } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Captions",
};

export default async function CaptionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect(`/auth/sign-in?redirectTo=/library/${id}/captions`);
  }

  const video = await db.query.videos.findFirst({
    where: eq(videos.id, id),
    with: { channel: true },
  });
  if (!video || video.channel.userId !== session.user.id) notFound();

  const captions = await listVideoCaptions(id);

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8">
      <Button asChild variant="ghost" size="sm" className="mb-4 -ml-2 gap-1">
        <Link href="/library">
          <ChevronLeft className="size-4" />
          Library
        </Link>
      </Button>

      <h1 className="text-2xl font-semibold tracking-tight">Captions</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {video.title}
      </p>

      <div className="mt-6">
        <CaptionManager
          videoId={video.id}
          initialCaptions={captions.map((caption) => ({
            language: caption.language,
            label: caption.label,
            kind: caption.kind,
          }))}
        />
      </div>
    </main>
  );
}

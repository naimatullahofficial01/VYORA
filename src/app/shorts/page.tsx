import type { Metadata } from "next";
import Link from "next/link";
import { Clapperboard, Video } from "lucide-react";
import { ShortsFeed } from "@/components/shorts-feed";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { listShorts } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Shorts",
  description: "Quick vertical videos on VYORA.",
};

export default async function ShortsPage() {
  const shorts = await listShorts(30);

  if (shorts.length === 0) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Shorts</h1>
        <Empty className="mt-8 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Clapperboard className="size-6" />
            </EmptyMedia>
            <EmptyTitle>No shorts yet</EmptyTitle>
            <EmptyDescription>
              Short vertical videos will appear here once creators publish them.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild size="sm">
              <Link href="/">
                <Video className="size-4" />
                Browse videos
              </Link>
            </Button>
          </EmptyContent>
        </Empty>
      </main>
    );
  }

  return (
    <main className="-mt-8">
      <ShortsFeed
        shorts={shorts.map((short) => ({
          id: short.id,
          title: short.title,
          description: short.description,
          playbackUrl: short.playbackUrl,
          thumbnailUrl: short.thumbnailUrl,
          channelName: short.channelName,
          channelHandle: short.channelHandle,
        }))}
      />
    </main>
  );
}
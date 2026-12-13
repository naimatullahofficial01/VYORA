import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { ListVideo } from "lucide-react";
import { SeriesCreateForm } from "@/components/series-create-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { auth } from "@/lib/auth";
import { getOrCreateChannel } from "@/lib/channels";
import { listChannelSeries } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Series",
};

export default async function StudioSeriesPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/sign-in?redirectTo=/studio/series");
  }

  const channel = await getOrCreateChannel(session.user.id, session.user.name);
  const rows = await listChannelSeries(channel.id);

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Series</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Group episodes into seasons for @{channel.handle}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/studio">Back to Studio</Link>
        </Button>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Create a series</CardTitle>
        </CardHeader>
        <CardContent>
          <SeriesCreateForm />
        </CardContent>
      </Card>

      <div className="mt-6">
        {rows.length === 0 ? (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ListVideo className="size-6" />
              </EmptyMedia>
              <EmptyTitle>No series yet</EmptyTitle>
              <EmptyDescription>
                Create a series, then assign videos to it from the video editor.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="grid gap-3">
            {rows.map((row) => (
              <Card key={row.id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <Link
                      href={`/series/${row.id}`}
                      className="font-medium hover:underline"
                    >
                      {row.title}
                    </Link>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {row.episodeCount} episode{row.episodeCount === 1 ? "" : "s"}
                    </p>
                  </div>
                  <Button asChild variant="ghost" size="sm">
                    <Link href={`/series/${row.id}`}>View</Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

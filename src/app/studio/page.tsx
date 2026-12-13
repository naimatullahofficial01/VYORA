import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { BarChart3, Eye, MessageSquare, ThumbsUp, Users } from "lucide-react";
import { StudioViewsChart } from "@/components/studio-views-chart";
import { CampaignList, TrafficBreakdown } from "@/components/traffic-breakdown";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { auth } from "@/lib/auth";
import { getOrCreateChannel } from "@/lib/channels";
import {
  countModerationQueue,
  getChannelCampaigns,
  getChannelTotals,
  getChannelTrafficSources,
  getStudioStats,
  getViewsOverTime,
} from "@/lib/queries";
import { fillSeries, formatWatchTime } from "@/lib/views-series";

export const metadata: Metadata = {
  title: "Studio",
};

const RANGES = [7, 28, 90] as const;
type Range = (typeof RANGES)[number];

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/sign-in?redirectTo=/studio");
  }

  const { range: rangeParam } = await searchParams;
  const parsedRange = Number(rangeParam);
  const range: Range = RANGES.includes(parsedRange as Range)
    ? (parsedRange as Range)
    : 28;

  const channel = await getOrCreateChannel(session.user.id, session.user.name);
  const [totals, stats, rawSeries, moderationCount, traffic, campaigns] =
    await Promise.all([
      getChannelTotals(channel.id, range),
      getStudioStats(channel.id),
      getViewsOverTime(channel.id, range),
      countModerationQueue(channel.id),
      getChannelTrafficSources(channel.id, range),
      getChannelCampaigns(channel.id, range),
    ]);

  const series = fillSeries(rawSeries, range);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Studio</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Analytics for @{channel.handle} · last {range} days
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-md border p-0.5">
            {RANGES.map((option) => (
              <Button
                key={option}
                asChild
                variant={option === range ? "secondary" : "ghost"}
                size="sm"
              >
                <Link href={`/studio?range=${option}`}>{option}d</Link>
              </Button>
            ))}
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/studio/moderation">
              Moderation{moderationCount > 0 ? ` (${moderationCount})` : ""}
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/studio/series">Series</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href={`/api/studio/export?range=${range}`} download>
              Export CSV
            </a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/library">Manage videos</Link>
          </Button>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={<Eye className="size-4" />}
          label={`Views (${range}d)`}
          value={totals.views}
        />
        <StatCard
          icon={<BarChart3 className="size-4" />}
          label="Videos"
          value={totals.videos}
        />
        <StatCard
          icon={<Users className="size-4" />}
          label="Subscribers"
          value={totals.subscribers}
        />
        <StatCard
          icon={<MessageSquare className="size-4" />}
          label="Comments"
          value={totals.comments}
        />
      </div>

      <Card className="mt-4">
        <CardContent className="flex items-center justify-between p-5">
          <div>
            <p className="text-xs text-muted-foreground">Watch time</p>
            <p className="text-xl font-semibold tabular-nums">
              {formatWatchTime(totals.watchSeconds)}
            </p>
          </div>
          <span className="text-xs text-muted-foreground">last {range} days</span>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Views over time</CardTitle>
        </CardHeader>
        <CardContent>
          {totals.views === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No views recorded yet. Share a video to start collecting analytics.
            </p>
          ) : (
            <StudioViewsChart data={series} />
          )}
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Traffic sources</CardTitle>
          </CardHeader>
          <CardContent>
            <TrafficBreakdown rows={traffic} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Campaigns</CardTitle>
          </CardHeader>
          <CardContent>
            <CampaignList rows={campaigns} />
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Video performance</CardTitle>
        </CardHeader>
        <CardContent>
          {stats.length === 0 ? (
            <Empty className="border border-dashed">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BarChart3 className="size-6" />
                </EmptyMedia>
                <EmptyTitle>No videos yet</EmptyTitle>
                <EmptyDescription>
                  Upload your first video to see how it performs.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button asChild size="sm">
                  <Link href="/upload">Upload video</Link>
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Video</TableHead>
                  <TableHead className="text-right">Views</TableHead>
                  <TableHead className="text-right">Likes</TableHead>
                  <TableHead className="text-right">Comments</TableHead>
                  <TableHead className="text-right">Status</TableHead>
                  <TableHead className="text-right">Analytics</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stats.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="max-w-[280px]">
                      <Link
                        href={`/studio/${row.id}`}
                        className="line-clamp-1 font-medium hover:underline"
                      >
                        {row.title}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.views}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <ThumbsUp className="size-3 text-muted-foreground" />
                        {row.likes}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.comments}
                    </TableCell>
                    <TableCell className="text-right capitalize">
                      {row.status}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="ghost" size="sm">
                        <Link href={`/studio/${row.id}`}>View</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
}) {
  return (
    <Card className="transition-shadow hover:shadow-sm">
      <CardContent className="p-5">
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
          {icon}
        </span>
        <p className="mt-3 text-2xl font-semibold tabular-nums tracking-tight">
          {value.toLocaleString("en-US")}
        </p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </CardContent>
    </Card>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  MessageSquare,
  ThumbsDown,
  ThumbsUp,
  Users,
} from "lucide-react";
import { StudioViewsChart } from "@/components/studio-views-chart";
import { CampaignList, TrafficBreakdown } from "@/components/traffic-breakdown";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { auth } from "@/lib/auth";
import { getOrCreateChannel } from "@/lib/channels";
import {
  getVideoAnalytics,
  getVideoCampaigns,
  getVideoTrafficSources,
  getVideoViewsOverTime,
} from "@/lib/queries";
import { fillSeries, formatWatchTime } from "@/lib/views-series";

export const metadata: Metadata = {
  title: "Video analytics",
};

export default async function VideoAnalyticsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect(`/auth/sign-in?redirectTo=/studio/${id}`);
  }

  const channel = await getOrCreateChannel(session.user.id, session.user.name);
  const analytics = await getVideoAnalytics(id, channel.id);
  if (!analytics) {
    notFound();
  }

  const [rawSeries, traffic, campaigns] = await Promise.all([
    getVideoViewsOverTime(id, 30),
    getVideoTrafficSources(id, 30),
    getVideoCampaigns(id, 30),
  ]);
  const series = fillSeries(rawSeries, 30);
  const likeShare =
    analytics.likes + analytics.dislikes > 0
      ? Math.round((analytics.likes / (analytics.likes + analytics.dislikes)) * 100)
      : 0;

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8">
      <Button asChild variant="ghost" size="sm" className="-ml-2 mb-4">
        <Link href="/studio">
          <ArrowLeft className="size-4" />
          Back to Studio
        </Link>
      </Button>

      <div className="flex flex-wrap items-start gap-4">
        {analytics.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={analytics.thumbnailUrl}
            alt=""
            className="h-24 w-40 shrink-0 rounded-md border object-cover"
          />
        ) : (
          <div className="h-24 w-40 shrink-0 rounded-md border bg-muted" />
        )}
        <div className="min-w-0 flex-1">
          <h1 className="line-clamp-2 text-2xl font-semibold tracking-tight">
            {analytics.title}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className="capitalize">{analytics.status}</span>
            <span aria-hidden>·</span>
            <span className="capitalize">{analytics.visibility}</span>
            <span aria-hidden>·</span>
            <span className="capitalize">{analytics.format}-form</span>
            <span aria-hidden>·</span>
            <span className="capitalize">{analytics.category}</span>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`/watch/${analytics.id}`}>Watch</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={`/library/${analytics.id}/edit`}>Edit details</Link>
            </Button>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Metric
          icon={<Eye className="size-4" />}
          label="Views (30 days)"
          value={analytics.views30.toLocaleString()}
          hint={`${analytics.views.toLocaleString()} all time`}
        />
        <Metric
          icon={<Users className="size-4" />}
          label="Unique viewers"
          value={analytics.uniqueViewers.toLocaleString()}
          hint="signed-in accounts"
        />
        <Metric
          icon={<ThumbsUp className="size-4" />}
          label="Likes"
          value={analytics.likes.toLocaleString()}
          hint={`${likeShare}% of reactions`}
        />
        <Metric
          icon={<MessageSquare className="size-4" />}
          label="Comments"
          value={analytics.comments.toLocaleString()}
        />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <Metric
          icon={<Clock className="size-4" />}
          label="Watch time"
          value={formatWatchTime(analytics.watchSeconds)}
        />
        <Metric
          icon={<Clock className="size-4" />}
          label="Average view"
          value={formatWatchTime(analytics.averageViewSeconds)}
          hint="per viewer"
        />
        <Metric
          icon={<CheckCircle2 className="size-4" />}
          label="Completion rate"
          value={`${analytics.completionRate}%`}
          hint={`${analytics.completions} completed`}
        />
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Views over time</CardTitle>
        </CardHeader>
        <CardContent>
          {analytics.views === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No views recorded yet. Share this video to start collecting analytics.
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
          <CardTitle className="text-base">Reactions</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-6 text-sm">
          <span className="inline-flex items-center gap-1.5">
            <ThumbsUp className="size-4 text-muted-foreground" />
            {analytics.likes.toLocaleString()} likes
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ThumbsDown className="size-4 text-muted-foreground" />
            {analytics.dislikes.toLocaleString()} dislikes
          </span>
          <span className="text-muted-foreground">
            {analytics.historyEntries.toLocaleString()} viewer
            {analytics.historyEntries === 1 ? "" : "s"} saved progress
          </span>
        </CardContent>
      </Card>
    </main>
  );
}

function Metric({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center gap-2 text-muted-foreground">
          {icon}
          <p className="text-xs">{label}</p>
        </div>
        <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
        {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

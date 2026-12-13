import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import {
  AlertTriangle,
  Eye,
  Film,
  MessageSquare,
  ShieldCheck,
  TrendingUp,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { auth } from "@/lib/auth";
import {
  countFlaggedComments,
  getPlatformOverview,
  isPlatformAdmin,
  listAdminChannels,
  listRecentPlatformVideos,
} from "@/lib/platform";

export const metadata: Metadata = {
  title: "Admin",
};

export default async function AdminPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/sign-in?redirectTo=/admin");
  }
  if (!isPlatformAdmin(session.user.email)) {
    redirect("/");
  }

  const [overview, channels, recentVideos, flagged] = await Promise.all([
    getPlatformOverview(),
    listAdminChannels(25),
    listRecentPlatformVideos(15),
    countFlaggedComments(),
  ]);

  const stats = [
    {
      label: "Users",
      value: overview.users.toLocaleString(),
      icon: Users,
    },
    {
      label: "Channels",
      value: overview.channels.toLocaleString(),
      icon: ShieldCheck,
    },
    {
      label: "Videos",
      value: overview.videos.toLocaleString(),
      hint: `${overview.publicVideos.toLocaleString()} public`,
      icon: Film,
    },
    {
      label: "Total views",
      value: overview.views.toLocaleString(),
      hint: `${overview.viewsLast7Days.toLocaleString()} in 7 days`,
      icon: Eye,
    },
    {
      label: "Comments",
      value: overview.comments.toLocaleString(),
      icon: MessageSquare,
    },
    {
      label: "Needs attention",
      value: (overview.failedVideos + flagged).toLocaleString(),
      hint: `${overview.failedVideos} failed · ${flagged} flagged`,
      icon: AlertTriangle,
    },
  ];

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Platform admin</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Overview of every user, channel and video on VYORA.
          </p>
        </div>
        <Badge variant="secondary" className="gap-1">
          <ShieldCheck className="size-3.5" />
          Owner
        </Badge>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((stat) => (
          <Card key={stat.label}>
            <CardContent className="flex items-start justify-between gap-3 p-5">
              <div>
                <p className="text-sm text-muted-foreground">{stat.label}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">
                  {stat.value}
                </p>
                {stat.hint ? (
                  <p className="mt-1 text-xs text-muted-foreground">{stat.hint}</p>
                ) : null}
              </div>
              <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <stat.icon className="size-5" />
              </span>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="size-4 text-muted-foreground" />
              Channels
            </CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Channel</TableHead>
                  <TableHead className="text-right">Videos</TableHead>
                  <TableHead className="pr-6 text-right">Subs</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {channels.map((channel) => (
                  <TableRow key={channel.id}>
                    <TableCell className="pl-6">
                      <Link
                        href={`/channel/${channel.handle}`}
                        className="font-medium hover:text-primary"
                      >
                        {channel.name}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {channel.ownerEmail}
                      </p>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {channel.videoCount}
                    </TableCell>
                    <TableCell className="pr-6 text-right tabular-nums">
                      {channel.subscriberCount}
                    </TableCell>
                  </TableRow>
                ))}
                {channels.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="py-8 text-center text-sm text-muted-foreground">
                      No channels yet.
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="size-4 text-muted-foreground" />
              Recent uploads
            </CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Video</TableHead>
                  <TableHead className="text-right">Status</TableHead>
                  <TableHead className="pr-6 text-right">Visibility</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentVideos.map((video) => (
                  <TableRow key={video.id}>
                    <TableCell className="max-w-[220px] pl-6">
                      <Link
                        href={`/watch/${video.id}`}
                        className="line-clamp-1 font-medium hover:text-primary"
                      >
                        {video.title}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {video.channelName}
                      </p>
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge
                        variant={
                          video.status === "ready"
                            ? "secondary"
                            : video.status === "failed"
                              ? "destructive"
                              : "outline"
                        }
                        className="capitalize"
                      >
                        {video.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="pr-6 text-right text-xs capitalize text-muted-foreground">
                      {video.visibility}
                    </TableCell>
                  </TableRow>
                ))}
                {recentVideos.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="py-8 text-center text-sm text-muted-foreground">
                      No uploads yet.
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

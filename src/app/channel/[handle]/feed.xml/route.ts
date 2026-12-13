import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { channels } from "@/lib/db/schema/app-schema";
import { listChannelFeedVideos } from "@/lib/queries";
import { buildRss, rssResponse } from "@/lib/rss";
import { siteUrlFromRequest } from "@/lib/site-url";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ handle: string }> },
) {
  const { handle } = await params;
  const channel = await db.query.channels.findFirst({
    where: eq(channels.handle, handle),
  });
  if (!channel) {
    return new Response("Channel not found.", { status: 404 });
  }

  const base = siteUrlFromRequest(request);
  const videos = await listChannelFeedVideos(channel.id, 40);

  const xml = buildRss({
    title: `${channel.name} on VYORA`,
    url: `${base}/channel/${channel.handle}`,
    description:
      channel.description || `Videos published by ${channel.name} on VYORA.`,
    feedUrl: `${base}/channel/${channel.handle}/feed.xml`,
    items: videos.map((video) => ({
      title: video.title,
      url: `${base}/watch/${video.id}`,
      publishedAt: video.publishedAt,
      author: video.channelName,
      description: video.description ?? "",
    })),
  });

  return rssResponse(xml);
}

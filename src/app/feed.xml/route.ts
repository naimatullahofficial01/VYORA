import { listFeedVideos } from "@/lib/queries";
import { buildRss, rssResponse } from "@/lib/rss";
import { siteUrlFromRequest } from "@/lib/site-url";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const base = siteUrlFromRequest(request);
  const videos = await listFeedVideos(40);

  const xml = buildRss({
    title: "VYORA",
    url: `${base}/`,
    description: "Fresh videos from creators on VYORA.",
    feedUrl: `${base}/feed.xml`,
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

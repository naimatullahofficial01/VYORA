import type { MetadataRoute } from "next";
import {
  listAllPublicChannels,
  listAllPublicPlaylists,
  listAllPublicVideos,
} from "@/lib/queries";
import { getSiteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = await getSiteUrl();

  const [videos, channels, playlists] = await Promise.all([
    listAllPublicVideos(),
    listAllPublicChannels(),
    listAllPublicPlaylists(),
  ]);

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: "hourly", priority: 1 },
    { url: `${base}/search`, changeFrequency: "weekly", priority: 0.5 },
  ];

  return [
    ...staticRoutes,
    ...videos.map((video) => ({
      url: `${base}/watch/${video.id}`,
      lastModified: video.publishedAt ?? undefined,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...channels.map((channel) => ({
      url: `${base}/channel/${channel.handle}`,
      lastModified: channel.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    ...playlists.map((playlist) => ({
      url: `${base}/playlists/${playlist.id}`,
      lastModified: playlist.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
  ];
}

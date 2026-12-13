export type RssItem = {
  title: string;
  url: string;
  publishedAt: Date | null;
  author: string;
  description: string;
};

export type RssChannel = {
  title: string;
  url: string;
  description: string;
  items: RssItem[];
  feedUrl?: string;
};

export function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Builds a valid RSS 2.0 document. Items keep the order they are given in, so
 * callers decide the ordering; the channel's lastBuildDate reflects the newest
 * item rather than the request time so caches stay stable.
 */
export function buildRss(channel: RssChannel) {
  const newest = channel.items.reduce<Date | null>((latest, item) => {
    if (!item.publishedAt) return latest;
    if (!latest || item.publishedAt > latest) return item.publishedAt;
    return latest;
  }, null);

  const items = channel.items
    .map((item) => {
      const published = item.publishedAt ?? new Date(0);
      return `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.url)}</link>
      <guid isPermaLink="true">${escapeXml(item.url)}</guid>
      <pubDate>${published.toUTCString()}</pubDate>
      <author>${escapeXml(item.author)}</author>
      <description>${escapeXml(item.description)}</description>
    </item>`;
    })
    .join("\n");

  const selfLink = channel.feedUrl
    ? `\n    <atom:link href="${escapeXml(channel.feedUrl)}" rel="self" type="application/rss+xml" />`
    : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(channel.title)}</title>
    <link>${escapeXml(channel.url)}</link>
    <description>${escapeXml(channel.description)}</description>
    <language>en</language>
    <lastBuildDate>${(newest ?? new Date()).toUTCString()}</lastBuildDate>${selfLink}
${items}
  </channel>
</rss>`;
}

export function rssResponse(xml: string) {
  return new Response(xml, {
    headers: {
      "content-type": "application/rss+xml; charset=utf-8",
      "cache-control": "public, max-age=600",
    },
  });
}

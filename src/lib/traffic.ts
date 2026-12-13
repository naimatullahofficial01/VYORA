export const TRAFFIC_SOURCES = [
  "direct",
  "internal",
  "search",
  "social",
  "external",
] as const;

export type TrafficSource = (typeof TRAFFIC_SOURCES)[number];

export const TRAFFIC_SOURCE_LABELS: Record<TrafficSource, string> = {
  direct: "Direct / no referrer",
  internal: "VYORA",
  search: "Search",
  social: "Social",
  external: "Other sites",
};

const SEARCH_MATCHES = [
  "google.",
  "bing.com",
  "duckduckgo.com",
  "yahoo.com",
  "search.yahoo",
  "ecosia.org",
  "brave.com",
  "startpage.com",
  "yandex.",
  "baidu.com",
  "qwant.com",
  "kagi.com",
];

const SOCIAL_MATCHES = [
  "youtube.com",
  "youtu.be",
  "twitter.com",
  "x.com",
  "facebook.com",
  "instagram.com",
  "reddit.com",
  "linkedin.com",
  "tiktok.com",
  "discord.com",
  "discord.gg",
  "whatsapp.com",
  "telegram.org",
  "t.me",
  "mastodon.social",
  "threads.net",
  "bsky.app",
  "pinterest.",
  "tumblr.com",
  "snapchat.com",
  "news.ycombinator.com",
];

export function normalizeHost(value: string | null | undefined) {
  if (!value) return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return null;
  const withoutPort = trimmed.replace(/:\d+$/, "");
  const withoutWww = withoutPort.replace(/^www\./, "");
  return withoutWww || null;
}

function hostMatches(host: string, pattern: string) {
  if (pattern.endsWith(".")) {
    return host.startsWith(pattern) || host.includes(`.${pattern}`);
  }
  return host === pattern || host.endsWith(`.${pattern}`);
}

/**
 * Turns a raw `document.referrer` into a coarse traffic-source bucket plus the
 * referrer host. Anything that is not a parseable http(s) URL is treated as
 * external rather than trusted, so junk input can never be misread as internal.
 */
export function classifyTraffic(input: {
  referrer?: string | null;
  siteHost?: string | null;
}): { source: TrafficSource; sourceHost: string | null } {
  const referrer = input.referrer?.trim();
  if (!referrer) return { source: "direct", sourceHost: null };

  let url: URL;
  try {
    url = new URL(referrer);
  } catch {
    return { source: "external", sourceHost: null };
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { source: "external", sourceHost: null };
  }

  const host = normalizeHost(url.hostname);
  if (!host) return { source: "direct", sourceHost: null };

  const site = normalizeHost(input.siteHost);
  if (site && (host === site || host.endsWith(`.${site}`))) {
    return { source: "internal", sourceHost: host };
  }
  if (SEARCH_MATCHES.some((pattern) => hostMatches(host, pattern))) {
    return { source: "search", sourceHost: host };
  }
  if (SOCIAL_MATCHES.some((pattern) => hostMatches(host, pattern))) {
    return { source: "social", sourceHost: host };
  }

  return { source: "external", sourceHost: host };
}

/**
 * Campaign tags arrive from arbitrary query strings. Keep them short and
 * printable so they are safe to store and group on.
 */
export function sanitizeUtmSource(value: string | null | undefined) {
  if (!value) return null;
  const cleaned = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 64);
  return cleaned || null;
}

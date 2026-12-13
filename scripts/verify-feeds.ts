/**
 * Verification for RSS feeds: XML escaping, item ordering, public-only
 * filtering, channel scoping and route responses.
 *
 * Run with: bun run verify:feeds
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, videos } from "@/lib/db/schema/app-schema";
import { buildRss, escapeXml } from "@/lib/rss";
import { GET as siteFeedGet } from "@/app/feed.xml/route";
import { GET as channelFeedGet } from "@/app/channel/[handle]/feed.xml/route";

const BASE = "http://localhost:4000";

let failures = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (!condition) failures += 1;
  console.log(
    `${condition ? "PASS" : "FAIL"} ${label}${condition ? "" : ` -> ${JSON.stringify(detail)}`}`,
  );
}

function count(haystack: string, needle: string) {
  return haystack.split(needle).length - 1;
}

async function signUp(email: string, password: string, name: string) {
  const response = await auth.handler(
    new Request(`${BASE}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", host: "localhost:4000" },
      body: JSON.stringify({ email, password, name }),
    }),
  );
  return response.status;
}

function siteFeed() {
  return siteFeedGet(
    new Request(`${BASE}/feed.xml`, { headers: { host: "localhost:4000" } }),
  );
}

function channelFeed(handle: string) {
  return channelFeedGet(
    new Request(`${BASE}/channel/${handle}/feed.xml`, {
      headers: { host: "localhost:4000" },
    }),
    { params: Promise.resolve({ handle }) },
  );
}

// ---------- escaping ----------
check("ampersand escaped", escapeXml("a & b") === "a &amp; b");
check("angle brackets escaped", escapeXml("<b>") === "&lt;b&gt;");
check("quotes escaped", escapeXml('"x"') === "&quot;x&quot;");
check("apostrophe escaped", escapeXml("it's") === "it&apos;s");

// ---------- document shape ----------
const doc = buildRss({
  title: "T & C",
  url: "https://example.com/",
  description: "desc",
  feedUrl: "https://example.com/feed.xml",
  items: [
    {
      title: "First",
      url: "https://example.com/watch/1",
      publishedAt: new Date("2024-01-01T00:00:00Z"),
      author: "Alice",
      description: "one",
    },
    {
      title: "Second",
      url: "https://example.com/watch/2",
      publishedAt: new Date("2024-02-01T00:00:00Z"),
      author: "Bob",
      description: "two",
    },
  ],
});
check("declares rss 2.0", doc.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"'));
check("declares atom namespace", doc.includes('xmlns:atom="http://www.w3.org/2005/Atom"'));
check("includes a self link", doc.includes('rel="self"'));
check("escapes the channel title", doc.includes("<title>T &amp; C</title>"));
check("one item per entry", count(doc, "<item>") === 2);
check("preserves the given order", doc.indexOf("First") < doc.indexOf("Second"));
check(
  "lastBuildDate reflects the newest item",
  doc.includes(new Date("2024-02-01T00:00:00Z").toUTCString()),
  doc.match(/<lastBuildDate>.*<\/lastBuildDate>/)?.[0],
);

const emptyDoc = buildRss({
  title: "Empty",
  url: "https://example.com/",
  description: "none",
  items: [],
});
check("empty feed has no items", !emptyDoc.includes("<item>"));

// ---------- seed ----------
const EMAIL = "verify-feeds@example.com";
const OTHER_EMAIL = "verify-feeds-other@example.com";
await db.delete(users).where(eq(users.email, EMAIL));
await db.delete(users).where(eq(users.email, OTHER_EMAIL));
if (
  (await signUp(EMAIL, "VerifyFeedsPass123!", "Feeds")) !== 200 ||
  (await signUp(OTHER_EMAIL, "VerifyFeedsPass123!", "Other")) !== 200
) {
  console.error("Could not create test sessions.");
  process.exit(1);
}
const owner = await db.query.user.findFirst({ where: eq(users.email, EMAIL) });
const otherOwner = await db.query.user.findFirst({
  where: eq(users.email, OTHER_EMAIL),
});
if (!owner || !otherOwner) {
  console.error("Could not load test users.");
  process.exit(1);
}

const handle = `verify-feeds-${Date.now().toString().slice(-6)}`;
const [channel] = await db
  .insert(channels)
  .values({
    userId: owner.id,
    name: "Feed & Friends <test>",
    handle,
    description: 'Videos with "quotes" & symbols',
  })
  .returning();

const [otherChannel] = await db
  .insert(channels)
  .values({
    userId: otherOwner.id,
    name: "Other feed channel",
    handle: `${handle}-other`,
  })
  .returning();

const published = new Date("2025-05-01T12:00:00Z");
const [publicVideo] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: 'Public & "loud" <video>',
    description: "A description with <tags> & ampersands",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: published,
  })
  .returning();

await db.insert(videos).values([
  {
    channelId: channel.id,
    title: "Private video",
    visibility: "private",
    status: "ready",
    provider: "local",
    publishedAt: published,
  },
  {
    channelId: channel.id,
    title: "Unlisted video",
    visibility: "unlisted",
    status: "ready",
    provider: "local",
    publishedAt: published,
  },
  {
    channelId: channel.id,
    title: "Processing video",
    visibility: "public",
    status: "processing",
    provider: "local",
    publishedAt: published,
  },
  {
    channelId: otherChannel.id,
    title: "Other channel public video",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: published,
  },
]);

// ---------- channel feed ----------
const channelResponse = await channelFeed(handle);
check("channel feed returns 200", channelResponse.status === 200, channelResponse.status);
check(
  "channel feed has an rss content type",
  (channelResponse.headers.get("content-type") ?? "").startsWith("application/rss+xml"),
  channelResponse.headers.get("content-type"),
);
const channelXml = await channelResponse.text();
check("channel feed includes the public video", channelXml.includes(`/watch/${publicVideo.id}`));
check("channel feed escapes the title", channelXml.includes("Public &amp; &quot;loud&quot; &lt;video&gt;"), channelXml.slice(0, 200));
check("channel feed escapes the channel name", channelXml.includes("Feed &amp; Friends &lt;test&gt;"));
check("channel feed excludes private videos", !channelXml.includes("Private video"));
check("channel feed excludes unlisted videos", !channelXml.includes("Unlisted video"));
check("channel feed excludes processing videos", !channelXml.includes("Processing video"));
check("channel feed excludes other channels", !channelXml.includes("Other channel public video"));
check("channel feed has exactly one item", count(channelXml, "<item>") === 1, count(channelXml, "<item>"));
check(
  "channel feed self link points at the channel feed",
  channelXml.includes(`/channel/${handle}/feed.xml`),
);
check(
  "channel feed uses the channel description",
  channelXml.includes("Videos with &quot;quotes&quot; &amp; symbols"),
);

const missing = await channelFeed("no-such-handle-here");
check("unknown channel feed is a 404", missing.status === 404, missing.status);

// ---------- site feed ----------
const siteResponse = await siteFeed();
check("site feed returns 200", siteResponse.status === 200, siteResponse.status);
const siteXml = await siteResponse.text();
check("site feed includes the public video", siteXml.includes(`/watch/${publicVideo.id}`));
check("site feed includes other public videos", siteXml.includes("Other channel public video"));
check("site feed excludes private videos", !siteXml.includes("Private video"));
check("site feed excludes unlisted videos", !siteXml.includes("Unlisted video"));
check(
  "site feed self link points at /feed.xml",
  siteXml.includes(`<atom:link href="${BASE}/feed.xml"`),
  siteXml.match(/<atom:link[^>]*>/)?.[0],
);
check("site feed is ordered newest first", (() => {
  const dates = [...siteXml.matchAll(/<pubDate>(.*?)<\/pubDate>/g)].map((m) =>
    new Date(m[1] ?? "").getTime(),
  );
  if (dates.length < 2) return true;
  return dates.every((time, i) => i === 0 || time <= dates[i - 1]);
})());

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(channels).where(eq(channels.id, otherChannel.id));
await db.delete(users).where(eq(users.id, owner.id));
await db.delete(users).where(eq(users.id, otherOwner.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

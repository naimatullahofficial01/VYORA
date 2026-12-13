/**
 * Verification for traffic-source attribution: referrer classification, UTM
 * capture on the view endpoint, and Studio aggregation queries.
 *
 * Run with: bun run verify:traffic
 */
import { and, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import {
  channels,
  videos,
  videoViews,
} from "@/lib/db/schema/app-schema";
import {
  getChannelCampaigns,
  getChannelTrafficSources,
  getVideoCampaigns,
  getVideoTrafficSources,
} from "@/lib/queries";
import {
  classifyTraffic,
  sanitizeUtmSource,
} from "@/lib/traffic";
import { POST as viewPost } from "@/app/api/videos/[id]/view/route";

const BASE = "http://localhost:4000";

let failures = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (!condition) failures += 1;
  console.log(
    `${condition ? "PASS" : "FAIL"} ${label}${condition ? "" : ` -> ${JSON.stringify(detail)}`}`,
  );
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

function viewRequest(videoId: string, body: unknown) {
  return new Request(`${BASE}/api/videos/${videoId}/view`, {
    method: "POST",
    headers: { "content-type": "application/json", host: "localhost:4000" },
    body: JSON.stringify(body),
  });
}

function recordView(videoId: string, body: unknown) {
  return viewPost(viewRequest(videoId, body), {
    params: Promise.resolve({ id: videoId }),
  });
}

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000);

// ---------- classifier unit behaviour ----------
{
  const direct = classifyTraffic({});
  check("no referrer is direct", direct.source === "direct" && direct.sourceHost === null, direct);

  const blank = classifyTraffic({ referrer: "   " });
  check("blank referrer is direct", blank.source === "direct", blank);

  const internal = classifyTraffic({
    referrer: "https://app.example.com/watch/abc",
    siteHost: "app.example.com",
  });
  check(
    "same host is internal",
    internal.source === "internal" && internal.sourceHost === "app.example.com",
    internal,
  );

  const subdomainInternal = classifyTraffic({
    referrer: "https://www.example.com/",
    siteHost: "example.com",
  });
  check("www subdomain counts as internal", subdomainInternal.source === "internal", subdomainInternal);

  const google = classifyTraffic({ referrer: "https://www.google.com/search?q=vyora" });
  check(
    "google is search",
    google.source === "search" && google.sourceHost === "google.com",
    google,
  );

  const regionalGoogle = classifyTraffic({ referrer: "https://news.google.co.uk/item" });
  check("regional google is search", regionalGoogle.source === "search", regionalGoogle);

  const youtube = classifyTraffic({ referrer: "https://m.youtube.com/watch?v=1" });
  check("youtube is social", youtube.source === "social", youtube);

  const twitter = classifyTraffic({ referrer: "https://twitter.com/vyora/status/1" });
  check("twitter is social", twitter.source === "social", twitter);

  const external = classifyTraffic({ referrer: "https://blog.example.org/post" });
  check(
    "unknown site is external",
    external.source === "external" && external.sourceHost === "blog.example.org",
    external,
  );

  const garbage = classifyTraffic({ referrer: "not a url" });
  check("unparseable referrer is external with no host", garbage.source === "external" && garbage.sourceHost === null, garbage);

  const script = classifyTraffic({ referrer: "javascript:alert(1)" });
  check("non-http scheme is external", script.source === "external" && script.sourceHost === null, script);

  const cased = classifyTraffic({ referrer: "HTTPS://WWW.Bing.COM:443/search" });
  check(
    "case and port normalised",
    cased.source === "search" && cased.sourceHost === "bing.com",
    cased,
  );

  const lookalike = classifyTraffic({ referrer: "https://notgoogle.com/" });
  check("lookalike host is not search", lookalike.source === "external", lookalike);
}

// ---------- utm sanitising ----------
check("utm lowercased", sanitizeUtmSource("Newsletter") === "newsletter");
check("utm strips punctuation and spaces", sanitizeUtmSource(" spring sale!! ") === "springsale");
check("empty utm is null", sanitizeUtmSource("   ") === null);
check("utm capped at 64 chars", (sanitizeUtmSource("a".repeat(200)) ?? "").length === 64);

// ---------- seed ----------
const EMAIL = "verify-traffic@example.com";

await db.delete(users).where(eq(users.email, EMAIL));
if ((await signUp(EMAIL, "VerifyTrafficPass123!", "Traffic")) !== 200) {
  console.error("Could not create test session.");
  process.exit(1);
}
const owner = await db.query.user.findFirst({ where: eq(users.email, EMAIL) });
if (!owner) {
  console.error("Could not load test user.");
  process.exit(1);
}

const [channel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: "Traffic", handle: "verify-traffic" })
  .returning();

const [video] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Traffic fixture",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
  })
  .returning();

const [secondVideo] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Second fixture",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
  })
  .returning();

const [emptyVideo] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "No views fixture",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
  })
  .returning();

// ---------- endpoint attribution ----------
const searchResponse = await recordView(video.id, {
  viewerKey: "traffic-viewer-search",
  referrer: "https://www.google.com/search?q=vyora",
  utmSource: "Newsletter",
});
const searchBody = (await searchResponse.json()) as { recorded: boolean };
check("search view accepted", searchResponse.status === 200 && searchBody.recorded === true, searchBody);

const [searchRow] = await db
  .select()
  .from(videoViews)
  .where(eq(videoViews.viewerKey, "traffic-viewer-search"));
check(
  "search view stored with host and campaign",
  searchRow?.source === "search" &&
    searchRow?.sourceHost === "google.com" &&
    searchRow?.utmSource === "newsletter",
  searchRow,
);

const repeatResponse = await recordView(video.id, {
  viewerKey: "traffic-viewer-search",
  referrer: "https://twitter.com/vyora",
});
const repeatBody = (await repeatResponse.json()) as { recorded: boolean };
check("repeat view is not double counted", repeatBody.recorded === false, repeatBody);
const repeatRows = await db
  .select()
  .from(videoViews)
  .where(
    and(
      eq(videoViews.videoId, video.id),
      eq(videoViews.viewerKey, "traffic-viewer-search"),
    ),
  );
check("first-touch attribution is kept", repeatRows.length === 1 && repeatRows[0]?.source === "search", repeatRows);

await recordView(video.id, {
  viewerKey: "traffic-viewer-internal",
  referrer: "http://localhost:4000/channel/verify-traffic",
});
await recordView(video.id, { viewerKey: "traffic-viewer-direct" });
await recordView(video.id, {
  viewerKey: "traffic-viewer-social",
  referrer: "https://twitter.com/vyora/status/1",
});
await recordView(video.id, {
  viewerKey: "traffic-viewer-junk",
  referrer: "definitely not a url",
});

const internalRow = await db.query.videoViews.findFirst({
  where: eq(videoViews.viewerKey, "traffic-viewer-internal"),
});
check("internal view classified", internalRow?.source === "internal", internalRow);

const directRow = await db.query.videoViews.findFirst({
  where: eq(videoViews.viewerKey, "traffic-viewer-direct"),
});
check("direct view classified", directRow?.source === "direct", directRow);

const junkRow = await db.query.videoViews.findFirst({
  where: eq(videoViews.viewerKey, "traffic-viewer-junk"),
});
check("junk referrer stored as external", junkRow?.source === "external", junkRow);

const badKey = await recordView(video.id, { viewerKey: "short" });
check("short viewer key rejected", badKey.status === 400, badKey.status);

const missing = await recordView("00000000-0000-0000-0000-000000000000", {
  viewerKey: "traffic-viewer-missing",
});
check("unknown video rejected", missing.status === 404, missing.status);

// ---------- aggregation ----------
const traffic = await getVideoTrafficSources(video.id, 30);
const bySource = new Map(traffic.map((row) => [row.source, row.views]));
check("aggregation totals every view", traffic.reduce((sum, row) => sum + row.views, 0) === 5, traffic);
check("search bucket counted", bySource.get("search") === 1, bySource.get("search"));
check("internal bucket counted", bySource.get("internal") === 1, bySource.get("internal"));
check("direct bucket counted", bySource.get("direct") === 1, bySource.get("direct"));
check("social bucket counted", bySource.get("social") === 1, bySource.get("social"));
check("external bucket counted", bySource.get("external") === 1, bySource.get("external"));

await db.insert(videoViews).values({
  videoId: video.id,
  viewerKey: "traffic-viewer-old",
  source: "social",
  sourceHost: "reddit.com",
  viewedAt: daysAgo(60),
});

const traffic30 = await getVideoTrafficSources(video.id, 30);
check("30-day window excludes old views", traffic30.reduce((sum, row) => sum + row.views, 0) === 5, traffic30);
const traffic90 = await getVideoTrafficSources(video.id, 90);
check("90-day window includes old views", traffic90.reduce((sum, row) => sum + row.views, 0) === 6, traffic90);

const campaigns = await getVideoCampaigns(video.id, 30);
check(
  "campaign aggregation groups tagged views",
  campaigns.length === 1 &&
    campaigns[0]?.campaign === "newsletter" &&
    campaigns[0]?.views === 1,
  campaigns,
);

await db.insert(videoViews).values({
  videoId: secondVideo.id,
  viewerKey: "traffic-viewer-second",
  source: "internal",
  sourceHost: "localhost",
  utmSource: "newsletter",
});

const channelTraffic = await getChannelTrafficSources(channel.id, 30);
check(
  "channel aggregation spans videos",
  channelTraffic.reduce((sum, row) => sum + row.views, 0) === 6,
  channelTraffic,
);
const channelCampaigns = await getChannelCampaigns(channel.id, 30);
check(
  "channel campaigns span videos",
  channelCampaigns.length === 1 && channelCampaigns[0]?.views === 2,
  channelCampaigns,
);

const emptyTraffic = await getVideoTrafficSources(emptyVideo.id, 30);
check("video without views returns no buckets", emptyTraffic.length === 0, emptyTraffic);
const emptyCampaigns = await getVideoCampaigns(emptyVideo.id, 30);
check("video without campaigns returns no rows", emptyCampaigns.length === 0, emptyCampaigns);

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

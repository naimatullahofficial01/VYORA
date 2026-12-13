/**
 * Verification for search sorting, duration filters, channel series and the
 * public series surface.
 *
 * Run with: bun run verify:discovery
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, series, videos, videoViews } from "@/lib/db/schema/app-schema";
import {
  listPublicChannelSeries,
  searchVideos,
} from "@/lib/queries";
import { GET as searchGet } from "@/app/api/search/route";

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

// ---------- seed ----------
const EMAIL = "verify-discovery@example.com";
await db.delete(channels).where(eq(channels.handle, "verify-discovery"));
await db.delete(users).where(eq(users.email, EMAIL));

if ((await signUp(EMAIL, "VerifyDiscovery123!", "Discovery")) !== 200) {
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
  .values({ userId: owner.id, name: "Discovery Channel", handle: "verify-discovery" })
  .returning();

const now = Date.now();
const seeded = await db
  .insert(videos)
  .values([
    {
      channelId: channel.id,
      title: "Quantum Quokka explained",
      description: "A deep dive into the quantum quokka phenomenon.",
      visibility: "public",
      status: "ready",
      provider: "local",
      durationSeconds: 120,
      category: "science",
      publishedAt: new Date(now - 5000),
    },
    {
      channelId: channel.id,
      title: "A much older quokka clip",
      description: "Archival footage of the quantum quokka.",
      visibility: "public",
      status: "ready",
      provider: "local",
      durationSeconds: 900,
      category: "science",
      publishedAt: new Date(now - 90000),
    },
    {
      channelId: channel.id,
      title: "Quokka marathon stream",
      description: "A very long quantum quokka stream.",
      visibility: "public",
      status: "ready",
      provider: "local",
      durationSeconds: 3600,
      category: "science",
      publishedAt: new Date(now - 2000),
    },
  ])
  .returning();

const [fresh, older, marathon] = seeded;

await db.insert(videoViews).values([
  { videoId: older.id, viewerKey: "a" },
  { videoId: older.id, viewerKey: "b" },
  { videoId: older.id, viewerKey: "c" },
  { videoId: fresh.id, viewerKey: "d" },
]);

// ---------- search sorting ----------
const relevance = await searchVideos("quantum quokka", { sort: "relevance" });
check(
  "relevance puts a title match first",
  relevance[0]?.id === fresh.id,
  relevance.map((row) => row.title),
);

const newest = await searchVideos("quantum quokka", { sort: "newest" });
check(
  "newest sorts by publish date",
  newest.map((row) => row.id).join(",") === [marathon.id, fresh.id, older.id].join(","),
  newest.map((row) => row.title),
);

const byViews = await searchVideos("quantum quokka", { sort: "views" });
check(
  "views sorts by watch count",
  byViews[0]?.id === older.id,
  byViews.map((row) => `${row.title}:${row.viewCount}`),
);

// ---------- duration filters ----------
const short = await searchVideos("quokka", { duration: "short" });
check(
  "short filter keeps only clips under 4 minutes",
  short.length === 1 && short[0].id === fresh.id,
  short.map((row) => row.durationSeconds),
);

const medium = await searchVideos("quokka", { duration: "medium" });
check(
  "medium filter keeps 4-20 minute videos",
  medium.length === 1 && medium[0].id === older.id,
  medium.map((row) => row.durationSeconds),
);

const long = await searchVideos("quokka", { duration: "long" });
check(
  "long filter keeps videos over 20 minutes",
  long.length === 1 && long[0].id === marathon.id,
  long.map((row) => row.durationSeconds),
);

// ---------- pagination ----------
const firstPage = await searchVideos("quokka", { sort: "newest", limit: 2 });
const secondPage = await searchVideos("quokka", { sort: "newest", limit: 2, offset: 2 });
check("limit caps page size", firstPage.length === 2, firstPage.length);
check("offset advances the page", secondPage.length === 1, secondPage.length);
check(
  "pages do not overlap",
  !firstPage.some((row) => secondPage.some((other) => other.id === row.id)),
);

// ---------- search API ----------
const apiResponse = await searchGet(
  new Request(`${BASE}/api/search?q=quokka&sort=views&duration=medium&limit=5`, {
    headers: { host: "localhost:4000" },
  }),
);
const apiBody = (await apiResponse.json()) as { results?: { id: string }[] };
check("search API honours sort and duration", apiResponse.status === 200 && apiBody.results?.[0]?.id === older.id, apiBody);

const badSort = await searchGet(
  new Request(`${BASE}/api/search?q=quokka&sort=bogus`, { headers: { host: "localhost:4000" } }),
);
check("search API rejects an invalid sort", badSort.status === 400, badSort.status);

// ---------- channel series surface ----------
const [seriesRow] = await db
  .insert(series)
  .values({ channelId: channel.id, title: "Quantum Quokka Files" })
  .returning();

await db
  .update(videos)
  .set({ seriesId: seriesRow.id, seasonNumber: 1, episodeNumber: 1 })
  .where(eq(videos.id, fresh.id));
await db
  .update(videos)
  .set({ seriesId: seriesRow.id, seasonNumber: 1, episodeNumber: 2 })
  .where(eq(videos.id, older.id));

const publicSeries = await listPublicChannelSeries(channel.id);
const entry = publicSeries.find((row) => row.id === seriesRow.id);
check("channel lists its public series", Boolean(entry), publicSeries);
check("public series counts episodes", entry?.episodeCount === 2, entry?.episodeCount);

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

/**
 * Verification for Studio period ranges and channel totals.
 *
 * Run with: bun run verify:studio-range
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import {
  channels,
  videos,
  videoViews,
  watchHistory,
} from "@/lib/db/schema/app-schema";
import { getChannelTotals, getViewsOverTime } from "@/lib/queries";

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

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

// ---------- seed ----------
const EMAIL = "verify-range@example.com";

await db.delete(users).where(eq(users.email, EMAIL));
await db.delete(users).where(eq(users.email, "verify-range-viewer@example.com"));

if ((await signUp(EMAIL, "VerifyRangePass123!", "Range")) !== 200) {
  console.error("Could not create test session.");
  process.exit(1);
}
if ((await signUp("verify-range-viewer@example.com", "VerifyRangePass123!", "Viewer")) !== 200) {
  console.error("Could not create viewer session.");
  process.exit(1);
}
const owner = await db.query.user.findFirst({ where: eq(users.email, EMAIL) });
const viewer = await db.query.user.findFirst({
  where: eq(users.email, "verify-range-viewer@example.com"),
});
if (!owner || !viewer) {
  console.error("Could not load test users.");
  process.exit(1);
}

const [channel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: "Range", handle: "verify-range" })
  .returning();

const [video] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Range fixture",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
  })
  .returning();

await db.insert(videoViews).values([
  { videoId: video.id, viewerKey: "recent-1", viewedAt: daysAgo(1) },
  { videoId: video.id, viewerKey: "recent-2", viewedAt: daysAgo(3) },
  { videoId: video.id, viewerKey: "mid", viewedAt: daysAgo(20) },
  { videoId: video.id, viewerKey: "old", viewedAt: daysAgo(60) },
]);

await db.insert(watchHistory).values([
  { videoId: video.id, userId: owner.id, positionSeconds: 10, watchedAt: daysAgo(1) },
  { videoId: video.id, userId: viewer.id, positionSeconds: 20, watchedAt: daysAgo(50) },
]);

// ---------- totals by range ----------
const week = await getChannelTotals(channel.id, 7);
check("7-day views counted", week.views === 2, week.views);
check("7-day watch time counted", week.watchSeconds === 10, week.watchSeconds);

const month = await getChannelTotals(channel.id, 28);
check("28-day views counted", month.views === 3, month.views);
check("28-day watch time counted", month.watchSeconds === 10, month.watchSeconds);

const quarter = await getChannelTotals(channel.id, 90);
check("90-day views counted", quarter.views === 4, quarter.views);
check("90-day watch time counted", quarter.watchSeconds === 30, quarter.watchSeconds);

const allTime = await getChannelTotals(channel.id);
check("unbounded totals count every view", allTime.views === 4, allTime.views);
check("unbounded totals count every watch entry", allTime.watchSeconds === 30, allTime.watchSeconds);
check("totals include video count", allTime.videos === 1, allTime.videos);

// ---------- empty channel ----------
const [emptyChannel] = await db
  .insert(channels)
  .values({ userId: viewer.id, name: "Empty", handle: "verify-range-empty" })
  .returning();
const emptyTotals = await getChannelTotals(emptyChannel.id, 28);
check("channel with no videos still resolves totals", emptyTotals.views === 0 && emptyTotals.videos === 0, emptyTotals);

// ---------- series ----------
const series7 = await getViewsOverTime(channel.id, 7);
check(
  "7-day series only includes recent days",
  series7.reduce((sum, row) => sum + row.views, 0) === 2,
  series7,
);

const series90 = await getViewsOverTime(channel.id, 90);
check(
  "90-day series includes all recent days",
  series90.reduce((sum, row) => sum + row.views, 0) === 4,
  series90,
);

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(channels).where(eq(channels.id, emptyChannel.id));
await db.delete(users).where(eq(users.id, owner.id));
await db.delete(users).where(eq(users.id, viewer.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

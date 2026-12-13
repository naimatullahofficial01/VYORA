/**
 * Verification for trending time ranges: ordering by recent views, that the
 * window limits which views count, and that only public ready videos appear.
 *
 * Run with: bun run verify:trending
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, videos, videoViews } from "@/lib/db/schema/app-schema";
import { listTrendingVideos } from "@/lib/queries";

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

const EMAIL = "verify-trending@example.com";
await db.delete(users).where(eq(users.email, EMAIL));

if ((await signUp(EMAIL, "VerifyTrendingPass123!", "Trending")) !== 200) {
  console.error("Could not create test session.");
  process.exit(1);
}
const owner = await db.query.user.findFirst({ where: eq(users.email, EMAIL) });
if (!owner) {
  console.error("Could not load test user.");
  process.exit(1);
}

const token = `zqx${Date.now().toString(36)}`;
const [channel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: `Trend ${token}`, handle: `trend-${token}` })
  .returning();

const now = Date.now();
const day = 24 * 60 * 60 * 1000;

const inserted = await db
  .insert(videos)
  .values([
    { channelId: channel.id, title: `Hot ${token}`, status: "ready", visibility: "public", publishedAt: new Date(now - 2 * day) },
    { channelId: channel.id, title: `Warm ${token}`, status: "ready", visibility: "public", publishedAt: new Date(now - 2 * day) },
    { channelId: channel.id, title: `Old ${token}`, status: "ready", visibility: "public", publishedAt: new Date(now - 2 * day) },
    { channelId: channel.id, title: `Hidden ${token}`, status: "ready", visibility: "private", publishedAt: new Date(now - day) },
    { channelId: channel.id, title: `Draft ${token}`, status: "processing", visibility: "public", publishedAt: new Date(now - day) },
  ])
  .returning();

const byTitle = (t: string) => inserted.find((v) => v.title.startsWith(t))!;
const hot = byTitle("Hot");
const warm = byTitle("Warm");
const old = byTitle("Old");
const hidden = byTitle("Hidden");
const draft = byTitle("Draft");

const views: { videoId: string; viewerKey: string; viewedAt: Date }[] = [];
function addViews(videoId: string, count: number, viewedAt: Date) {
  for (let i = 0; i < count; i += 1) {
    views.push({ videoId, viewerKey: `tr-${videoId}-${i}-${token}`, viewedAt });
  }
}
// Recent (within 1 day)
addViews(hot.id, 5, new Date(now - 60 * 60 * 1000));
addViews(warm.id, 3, new Date(now - 2 * 60 * 60 * 1000));
// Older (10 days ago) — only counts in the 30-day window
addViews(old.id, 9, new Date(now - 10 * day));
// Hidden/draft views should never surface them
addViews(hidden.id, 20, new Date(now - 60 * 60 * 1000));
addViews(draft.id, 20, new Date(now - 60 * 60 * 1000));

await db.insert(videoViews).values(views);

const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
const contains = (rows: { id: string }[], video: { id: string }) => rows.some((r) => r.id === video.id);

const daily = await listTrendingVideos(1, 50);
check("daily trending puts the hottest recent video first", daily[0]?.id === hot.id, ids(daily));
check("daily trending includes warm", contains(daily, warm), ids(daily));
check("daily trending excludes a 10-day-old video", !contains(daily, old), ids(daily));
check("trending excludes private videos", !contains(daily, hidden), ids(daily));
check("trending excludes non-ready videos", !contains(daily, draft), ids(daily));

const weekly = await listTrendingVideos(7, 50);
check("weekly trending still excludes the 10-day-old video", !contains(weekly, old), ids(weekly));

const monthly = await listTrendingVideos(30, 50);
check("monthly trending includes the older video", contains(monthly, old), ids(monthly));
check("monthly trending orders by total window views", monthly[0]?.id === old.id, ids(monthly));
check("monthly trending still excludes private videos", !contains(monthly, hidden), ids(monthly));
check("monthly trending still excludes non-ready videos", !contains(monthly, draft), ids(monthly));

const limited = await listTrendingVideos(30, 2);
check("trending honours the limit", limited.length === 2, limited.length);

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

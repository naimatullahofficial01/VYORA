/**
 * Verification for per-video Studio analytics.
 *
 * Run with: bun run verify:studio
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import {
  channels,
  comments,
  videoReactions,
  videos,
  videoViews,
  watchHistory,
} from "@/lib/db/schema/app-schema";
import { getVideoAnalytics, getVideoViewsOverTime } from "@/lib/queries";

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

const emails = [
  "verify-studio-owner@example.com",
  "verify-studio-viewer1@example.com",
  "verify-studio-viewer2@example.com",
];

await db.delete(channels).where(eq(channels.handle, "verify-studio-owner"));
await db.delete(channels).where(eq(channels.handle, "verify-studio-other"));
for (const email of emails) {
  await db.delete(users).where(eq(users.email, email));
}

for (const email of emails) {
  const status = await signUp(email, "VerifyStudioPass123!", email.split("@")[0]);
  if (status !== 200) {
    console.error(`Could not create ${email}.`);
    process.exit(1);
  }
}

const [owner, viewer1, viewer2] = await Promise.all(
  emails.map((email) => db.query.user.findFirst({ where: eq(users.email, email) })),
);
if (!owner || !viewer1 || !viewer2) {
  console.error("Could not load test users.");
  process.exit(1);
}

const [ownerChannel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: "Studio Owner", handle: "verify-studio-owner" })
  .returning();
const [otherChannel] = await db
  .insert(channels)
  .values({ userId: viewer2.id, name: "Other Channel", handle: "verify-studio-other" })
  .returning();

const [video] = await db
  .insert(videos)
  .values({
    channelId: ownerChannel.id,
    title: "Analytics fixture",
    visibility: "public",
    status: "ready",
    provider: "local",
    durationSeconds: 100,
    category: "technology",
    publishedAt: new Date(),
  })
  .returning();

await db.insert(videoViews).values([
  { videoId: video.id, userId: viewer1.id, viewerKey: "viewer-1" },
  { videoId: video.id, viewerKey: "anon-a" },
  { videoId: video.id, viewerKey: "anon-b" },
]);

await db.insert(videoReactions).values([
  { videoId: video.id, userId: viewer1.id, kind: "like" },
  { videoId: video.id, userId: viewer2.id, kind: "dislike" },
]);

await db.insert(comments).values([
  { videoId: video.id, authorId: viewer1.id, body: "First" },
  { videoId: video.id, authorId: viewer2.id, body: "Second" },
]);

await db.insert(watchHistory).values([
  { videoId: video.id, userId: viewer1.id, positionSeconds: 60, completed: false },
  { videoId: video.id, userId: viewer2.id, positionSeconds: 100, completed: true },
]);

const analytics = await getVideoAnalytics(video.id, ownerChannel.id);
check("analytics returns the owned video", Boolean(analytics), analytics);
if (analytics) {
  check("views counted", analytics.views === 3, analytics.views);
  check("30-day views counted", analytics.views30 === 3, analytics.views30);
  check("unique signed-in viewers counted", analytics.uniqueViewers === 1, analytics.uniqueViewers);
  check("likes counted", analytics.likes === 1, analytics.likes);
  check("dislikes counted", analytics.dislikes === 1, analytics.dislikes);
  check("comments counted", analytics.comments === 2, analytics.comments);
  check("watch seconds summed", analytics.watchSeconds === 160, analytics.watchSeconds);
  check("average view seconds derived", analytics.averageViewSeconds === 80, analytics.averageViewSeconds);
  check("completions counted", analytics.completions === 1, analytics.completions);
  check("completion rate derived", analytics.completionRate === 50, analytics.completionRate);
  check("format and category carried", analytics.format === "long" && analytics.category === "technology", {
    format: analytics.format,
    category: analytics.category,
  });
}

const foreign = await getVideoAnalytics(video.id, otherChannel.id);
check("another channel gets no analytics for this video", foreign === null, foreign);

const series = await getVideoViewsOverTime(video.id, 30);
const today = new Date().toISOString().slice(0, 10);
check(
  "per-video series reports today's views",
  series.some((row) => row.day === today && row.views === 3),
  series,
);

await db.delete(channels).where(eq(channels.id, ownerChannel.id));
await db.delete(channels).where(eq(channels.id, otherChannel.id));
for (const account of [owner, viewer1, viewer2]) {
  await db.delete(users).where(eq(users.id, account.id));
}

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

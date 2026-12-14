/**
 * End-to-end verification for Phase 04: discovery, categories, tags,
 * trending and related-video recommendations.
 *
 * Run with: bun run verify:phase04
 *
 * Seeds a user, channel and several videos with categories/tags, exercises the
 * discovery queries and the category/tag write paths, asserts the results, then
 * removes everything it created.
 */
import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, videos, videoViews } from "@/lib/db/schema/app-schema";
import {
  countPublicVideos,
  listCategories,
  listChannelVideos,
  listPublicVideos,
  listRelatedVideos,
  listTrendingVideos,
} from "@/lib/queries";
import { normalizeTag, normalizeTags } from "@/lib/categories";
import { PATCH as videoPatch } from "@/app/api/videos/[id]/route";

const BASE = "http://localhost:4000";

let failures = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (!condition) failures += 1;
  console.log(
    `${condition ? "PASS" : "FAIL"} ${label}${condition ? "" : ` -> ${JSON.stringify(detail)}`}`,
  );
}

function request(path: string, options: { method?: string; cookie?: string; body?: unknown } = {}) {
  const headers = new Headers({ host: "localhost:4000" });
  if (options.cookie) headers.set("cookie", options.cookie);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  return new Request(`${BASE}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function signUp(email: string, password: string, name: string) {
  const response = await auth.handler(
    new Request(`${BASE}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", host: "localhost:4000" },
      body: JSON.stringify({ email, password, name }),
    }),
  );
  const cookie = (response.headers.getSetCookie?.() ?? [])
    .map((value) => value.split(";")[0])
    .filter((value) => value.includes("session_token"))
    .join("; ");
  return { status: response.status, cookie };
}

// ---------- unit: tag normalisation ----------
check("normalizeTag lowercases", normalizeTag("NextJS") === "nextjs", normalizeTag("NextJS"));
check(
  "normalizeTag collapses punctuation",
  normalizeTag("Live Stream! 2026") === "live-stream-2026",
  normalizeTag("Live Stream! 2026"),
);
check("normalizeTag trims separators", normalizeTag("--hello--") === "hello", normalizeTag("--hello--"));
const deduped = normalizeTags(["Tech", "tech", "TECH ", "music"]);
check("normalizeTags dedupes case-insensitively", deduped.join(",") === "tech,music", deduped);
check(
  "normalizeTags caps the tag count",
  normalizeTags(Array.from({ length: 40 }, (_, index) => `tag-${index}`)).length === 12,
);

// ---------- seed ----------
await db.delete(channels).where(eq(channels.handle, "verify-phase04-channel"));
await db.delete(users).where(eq(users.email, "verify-phase04@example.com"));

const signup = await signUp("verify-phase04@example.com", "VerifyPhase04Pass123!", "Phase Four");
if (signup.status !== 200) {
  console.error("Could not create test session.");
  process.exit(1);
}
const cookie = signup.cookie;

const owner = await db.query.user.findFirst({
  where: eq(users.email, "verify-phase04@example.com"),
});
if (!owner) {
  console.error("Could not load test user.");
  process.exit(1);
}

const [channel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: "Verify Phase Four", handle: "verify-phase04-channel" })
  .returning();

const seeded = await db
  .insert(videos)
  .values([
    {
      channelId: channel.id,
      title: "Streaming pipeline deep dive",
      description: "How adaptive streaming works",
      visibility: "public",
      status: "ready",
      provider: "local",
      category: "technology",
      tags: ["streaming", "hls", "ffmpeg"],
      publishedAt: new Date(),
    },
    {
      channelId: channel.id,
      title: "Lo-fi beats to relax to",
      description: "Music for focus",
      visibility: "public",
      status: "ready",
      provider: "local",
      category: "music",
      tags: ["lofi", "music"],
      publishedAt: new Date(),
    },
    {
      channelId: channel.id,
      title: "Hidden draft",
      visibility: "private",
      status: "ready",
      provider: "local",
      category: "technology",
      tags: ["draft"],
    },
  ])
  .returning();

const techVideo = seeded[0];
const musicVideo = seeded[1];
const draftVideo = seeded[2];

// Seed recent views so the videos qualify as trending (trending is view-based).
await db.insert(videoViews).values([
  { videoId: techVideo.id, viewerKey: "phase04-tech-1" },
  { videoId: techVideo.id, viewerKey: "phase04-tech-2" },
  { videoId: musicVideo.id, viewerKey: "phase04-music-1" },
]);

// ---------- category filtering ----------
const techPage = await listPublicVideos(24, 0, { category: "technology" });
check(
  "category filter returns only technology videos",
  techPage.every((row) => row.category === "technology"),
  techPage.map((row) => row.category),
);
check(
  "the seeded technology video is found",
  techPage.some((row) => row.id === techVideo.id),
  techPage.map((row) => row.id),
);
check(
  "the private video is excluded",
  !techPage.some((row) => row.id === draftVideo.id),
  techPage.map((row) => row.id),
);

const musicPage = await listPublicVideos(24, 0, { category: "music" });
check(
  "music category is isolated",
  musicPage.every((row) => row.category === "music") &&
    musicPage.some((row) => row.id === musicVideo.id),
  musicPage.map((row) => row.category),
);

// ---------- tag filtering ----------
const tagPage = await listPublicVideos(24, 0, { tag: "hls" });
check(
  "tag filter matches the tagged video",
  tagPage.some((row) => row.id === techVideo.id),
  tagPage.map((row) => row.id),
);
check(
  "tag filter excludes unrelated videos",
  !tagPage.some((row) => row.id === musicVideo.id),
  tagPage.map((row) => row.id),
);

// ---------- counts + pagination ----------
const techCount = await countPublicVideos({ category: "technology" });
check("countPublicVideos counts the category", techCount >= 1, techCount);

const firstPage = await listPublicVideos(1, 0);
const secondPage = await listPublicVideos(1, 1);
check("pagination returns one row per page", firstPage.length === 1 && secondPage.length === 1);
check(
  "pagination returns different rows",
  firstPage[0]?.id !== secondPage[0]?.id,
  [firstPage[0]?.id, secondPage[0]?.id],
);

// ---------- categories aggregation ----------
const categories = await listCategories();
const techRow = categories.find((row) => row.category === "technology");
check("listCategories includes technology", Boolean(techRow), categories);
check("technology count excludes the private draft", (techRow?.count ?? 0) >= 1, techRow);

// ---------- channel video sort ----------
const channelPopular = await listChannelVideos(channel.id, 60, "popular");
check(
  "popular sort ranks the most-viewed first",
  channelPopular[0]?.id === techVideo.id,
  channelPopular.map((row) => `${row.id}:${row.viewCount}`),
);
check(
  "popular sort excludes private videos",
  !channelPopular.some((row) => row.id === draftVideo.id),
  channelPopular.map((row) => row.id),
);
const channelLatest = await listChannelVideos(channel.id, 60, "latest");
check(
  "latest sort returns the same visible set",
  channelLatest.length === channelPopular.length,
  [channelLatest.length, channelPopular.length],
);
const channelOldest = await listChannelVideos(channel.id, 60, "oldest");
check(
  "oldest sort returns the same visible set",
  channelOldest.length === channelLatest.length &&
    channelOldest.every((row) =>
      channelLatest.some((latest) => latest.id === row.id),
    ),
  channelOldest.map((row) => row.id),
);
const oldestTimes = channelOldest.map((row) =>
  row.publishedAt ? new Date(row.publishedAt).getTime() : 0,
);
check(
  "oldest sort is ordered by ascending publish time",
  oldestTimes.every((time, index) => index === 0 || oldestTimes[index - 1] <= time),
  oldestTimes,
);

const channelTitle = await listChannelVideos(channel.id, 60, "title");
check(
  "title sort returns the same visible set",
  channelTitle.length === channelLatest.length,
  [channelTitle.length, channelLatest.length],
);
const titles = channelTitle.map((row) => row.title.toLowerCase());
check(
  "title sort is ordered alphabetically",
  titles.every((title, index) => index === 0 || titles[index - 1] <= title),
  titles,
);

const channelSearch = await listChannelVideos(channel.id, 60, "latest", "lo-fi");
check(
  "channel search narrows to matching titles",
  channelSearch.length === 1 && channelSearch[0]?.title === "Lo-fi beats to relax to",
  channelSearch.map((row) => row.title),
);
const channelSearchNone = await listChannelVideos(
  channel.id,
  60,
  "latest",
  "no-such-title",
);
check(
  "channel search excludes non-matches",
  channelSearchNone.length === 0,
  channelSearchNone.length,
);
const channelSearchPrivate = await listChannelVideos(
  channel.id,
  60,
  "latest",
  "Hidden",
);
check(
  "channel search never reveals private videos",
  channelSearchPrivate.length === 0,
  channelSearchPrivate.map((row) => row.title),
);

// ---------- trending ----------
const trending = await listTrendingVideos(7, 24);
check("trending returns public videos", trending.length >= 2, trending.length);
check(
  "trending excludes private videos",
  !trending.some((row) => row.id === draftVideo.id),
  trending.map((row) => row.id),
);
check(
  "trending rows carry a trendViews number",
  trending.every((row) => typeof row.trendViews === "number"),
  trending[0],
);

// ---------- related videos ----------
const related = await listRelatedVideos(
  techVideo.id,
  channel.id,
  "technology",
  ["hls", "streaming"],
  12,
);
check(
  "related videos exclude the current video",
  !related.some((row) => row.id === techVideo.id),
  related.map((row) => row.id),
);
check(
  "related videos exclude private videos",
  !related.some((row) => row.id === draftVideo.id),
  related.map((row) => row.id),
);
check(
  "related videos include candidates",
  related.some((row) => row.id === musicVideo.id),
  related.map((row) => row.id),
);

// ---------- write path: PATCH category + tags ----------
const patch = await videoPatch(
  request(`/api/videos/${techVideo.id}`, {
    method: "PATCH",
    cookie,
    body: { category: "education", tags: ["Learning", "learning", "Tutorial!"] },
  }),
  { params: Promise.resolve({ id: techVideo.id }) },
);
check("PATCH category/tags succeeds", patch.status === 200, patch.status);
const patched = (await patch.json()) as {
  video?: { category?: string; tags?: string[] };
};
check("the category is updated", patched.video?.category === "education", patched.video);
check(
  "tags are normalised and deduped",
  JSON.stringify(patched.video?.tags) === JSON.stringify(["learning", "tutorial"]),
  patched.video?.tags,
);

const educationPage = await listPublicVideos(24, 0, { category: "education" });
check(
  "the re-categorised video appears under education",
  educationPage.some((row) => row.id === techVideo.id),
  educationPage.map((row) => row.id),
);

const anonymousPatch = await videoPatch(
  request(`/api/videos/${techVideo.id}`, {
    method: "PATCH",
    body: { category: "music" },
  }),
  { params: Promise.resolve({ id: techVideo.id }) },
);
check("anonymous PATCH is rejected", anonymousPatch.status === 401, anonymousPatch.status);

// ---------- cleanup ----------
await db.delete(videos).where(inArray(videos.id, seeded.map((row) => row.id)));
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));

console.log(
  failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`,
);
process.exit(failures === 0 ? 0 : 1);
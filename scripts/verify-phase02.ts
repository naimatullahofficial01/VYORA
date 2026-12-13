/**
 * End-to-end verification for Phase 02: view tracking, Watch later and
 * creator Studio analytics.
 *
 * Run with: bun run scripts/verify-phase02.ts
 *
 * It seeds a user, a channel and a video, exercises the view, saved and
 * studio routes (calling the route handlers directly), asserts the expected
 * status codes and payloads, then removes everything it created.
 */
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { user as users } from "@/lib/db/schema/auth-schema";
import {
  channels,
  comments,
  savedVideos,
  subscriptions,
  videos,
  videoViews,
  watchHistory,
} from "@/lib/db/schema/app-schema";
import {
  countViews,
  getChannelTotals,
  getStudioStats,
  getViewsOverTime,
  isSaved,
  listSavedVideos,
} from "@/lib/queries";

import {
  GET as viewGet,
  POST as viewPost,
} from "@/app/api/videos/[id]/view/route";
import { GET as savedGet, POST as savedPost } from "@/app/api/saved/route";
import { GET as studioGet } from "@/app/api/studio/route";

const BASE = "http://localhost:4000";

let failures = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (!condition) failures += 1;
  console.log(
    `${condition ? "PASS" : "FAIL"} ${label}${condition ? "" : ` -> ${JSON.stringify(detail)}`}`,
  );
}

function request(
  path: string,
  options: { method?: string; cookie?: string; body?: unknown } = {},
) {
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

// ---------- seed ----------
await db.delete(channels).where(eq(channels.handle, "verify-phase02-channel"));
await db.delete(users).where(eq(users.email, "verify-phase02@example.com"));

const signup = await signUp(
  "verify-phase02@example.com",
  "VerifyPhase02Pass123!",
  "Phase Two",
);
if (signup.status !== 200) {
  console.error("Could not create test session.");
  process.exit(1);
}
const cookie = signup.cookie;

const owner = await db.query.user.findFirst({
  where: eq(users.email, "verify-phase02@example.com"),
});
if (!owner) {
  console.error("Could not load test user.");
  process.exit(1);
}

const [channel] = await db
  .insert(channels)
  .values({
    userId: owner.id,
    name: "Verify Phase Two",
    handle: "verify-phase02-channel",
  })
  .returning();

const [video] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Studio analytics explained",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
  })
  .returning();

const [privateVideo] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Unlisted draft",
    visibility: "private",
    status: "ready",
    provider: "local",
  })
  .returning();

// ---------- view tracking ----------
const firstView = await viewPost(
  request(`/api/videos/${video.id}/view`, {
    method: "POST",
    body: { viewerKey: "verify-viewer-key-0001" },
  }),
  { params: Promise.resolve({ id: video.id }) },
);
check("POST view succeeds", firstView.status === 200, firstView.status);
const firstViewBody = (await firstView.json()) as {
  recorded?: boolean;
  views?: number;
};
check("the first view is recorded", firstViewBody.recorded === true, firstViewBody);
check("the view count is 1", firstViewBody.views === 1, firstViewBody);

const repeatView = await viewPost(
  request(`/api/videos/${video.id}/view`, {
    method: "POST",
    body: { viewerKey: "verify-viewer-key-0001" },
  }),
  { params: Promise.resolve({ id: video.id }) },
);
const repeatViewBody = (await repeatView.json()) as {
  recorded?: boolean;
  views?: number;
};
check("a repeat viewer is not counted twice", repeatViewBody.recorded === false, repeatViewBody);
check("the view count stays at 1", repeatViewBody.views === 1, repeatViewBody);

const secondViewer = await viewPost(
  request(`/api/videos/${video.id}/view`, {
    method: "POST",
    body: { viewerKey: "verify-viewer-key-0002" },
  }),
  { params: Promise.resolve({ id: video.id }) },
);
check(
  "a second viewer is counted",
  ((await secondViewer.json()) as { views?: number }).views === 2,
);

check("countViews matches", (await countViews(video.id)) === 2);

const signedInView = await viewPost(
  request(`/api/videos/${video.id}/view`, {
    method: "POST",
    cookie,
    body: { viewerKey: "verify-viewer-key-0003" },
  }),
  { params: Promise.resolve({ id: video.id }) },
);
check(
  "a signed-in viewer is recorded",
  ((await signedInView.json()) as { views?: number }).views === 3,
);

const badView = await viewPost(
  request(`/api/videos/${video.id}/view`, {
    method: "POST",
    body: { viewerKey: "short" },
  }),
  { params: Promise.resolve({ id: video.id }) },
);
check("an invalid viewer key is rejected", badView.status === 400, badView.status);

const missingView = await viewPost(
  request("/api/videos/does-not-exist/view", {
    method: "POST",
    body: { viewerKey: "verify-viewer-key-0004" },
  }),
  { params: Promise.resolve({ id: "does-not-exist" }) },
);
check("viewing a missing video returns 404", missingView.status === 404, missingView.status);

const privateView = await viewPost(
  request(`/api/videos/${privateVideo.id}/view`, {
    method: "POST",
    body: { viewerKey: "verify-viewer-key-0005" },
  }),
  { params: Promise.resolve({ id: privateVideo.id }) },
);
check(
  "private videos cannot be viewed anonymously",
  privateView.status === 404,
  privateView.status,
);

const viewCount = await viewGet(request(`/api/videos/${video.id}/view`), {
  params: Promise.resolve({ id: video.id }),
});
check(
  "GET view count succeeds",
  ((await viewCount.json()) as { views?: number }).views === 3,
);

// ---------- watch later ----------
check("the video is not saved yet", (await isSaved(owner.id, video.id)) === false);

const save = await savedPost(
  request("/api/saved", {
    method: "POST",
    cookie,
    body: { videoId: video.id },
  }),
);
check("POST save succeeds", save.status === 200, save.status);
check(
  "the video is saved",
  ((await save.json()) as { saved?: boolean }).saved === true,
);
check("isSaved reflects the change", (await isSaved(owner.id, video.id)) === true);
check("the saved list contains the video", (await listSavedVideos(owner.id)).length === 1);

const saveAgain = await savedPost(
  request("/api/saved", {
    method: "POST",
    cookie,
    body: { videoId: video.id },
  }),
);
check(
  "saving again removes the video",
  ((await saveAgain.json()) as { saved?: boolean }).saved === false,
);
check("isSaved reflects the removal", (await isSaved(owner.id, video.id)) === false);
check("the saved list is empty", (await listSavedVideos(owner.id)).length === 0);

await savedPost(
  request("/api/saved", {
    method: "POST",
    cookie,
    body: { videoId: video.id, save: true },
  }),
);

const savedList = await savedGet(request("/api/saved", { cookie }));
const savedBody = (await savedList.json()) as { videos?: unknown[] };
check("GET saved succeeds", savedList.status === 200, savedList.status);
check("GET saved lists the video", (savedBody.videos?.length ?? 0) === 1, savedBody);

const anonymousSaved = await savedGet(request("/api/saved"));
check("saved requires a session", anonymousSaved.status === 401, anonymousSaved.status);

const anonymousSave = await savedPost(
  request("/api/saved", { method: "POST", body: { videoId: video.id } }),
);
check("saving requires a session", anonymousSave.status === 401, anonymousSave.status);

const missingSave = await savedPost(
  request("/api/saved", {
    method: "POST",
    cookie,
    body: { videoId: "does-not-exist" },
  }),
);
check("saving a missing video returns 404", missingSave.status === 404, missingSave.status);

// ---------- studio analytics ----------
const studio = await studioGet(request("/api/studio", { cookie }));
check("GET studio succeeds", studio.status === 200, studio.status);
const studioBody = (await studio.json()) as {
  channel?: { handle?: string };
  totals?: { views?: number; videos?: number; comments?: number; subscribers?: number };
  stats?: { id: string; views: number }[];
  viewsOverTime?: { day: string; views: number }[];
};
check(
  "studio reports the channel",
  studioBody.channel?.handle === "verify-phase02-channel",
  studioBody.channel,
);
check("studio totals count views", studioBody.totals?.views === 3, studioBody.totals);
check(
  "studio totals count both videos",
  studioBody.totals?.videos === 2,
  studioBody.totals,
);
check(
  "studio lists per-video stats",
  (studioBody.stats?.length ?? 0) === 2,
  studioBody.stats,
);
check(
  "per-video view counts are correct",
  studioBody.stats?.find((row) => row.id === video.id)?.views === 3,
  studioBody.stats,
);
check(
  "studio returns a daily series",
  (studioBody.viewsOverTime?.length ?? 0) >= 1,
  studioBody.viewsOverTime,
);

const anonymousStudio = await studioGet(request("/api/studio"));
check("studio requires a session", anonymousStudio.status === 401, anonymousStudio.status);

// ---------- query helpers ----------
const stats = await getStudioStats(channel.id);
check("getStudioStats returns both videos", stats.length === 2);
const totals = await getChannelTotals(channel.id);
check("getChannelTotals counts views", totals.views === 3, totals);
const series = await getViewsOverTime(channel.id, 30);
check("getViewsOverTime returns today's bucket", series.length >= 1, series);

// ---------- cleanup ----------
await db.delete(savedVideos).where(eq(savedVideos.userId, owner.id));
await db.delete(videoViews).where(eq(videoViews.videoId, video.id));
await db
  .delete(comments)
  .where(eq(comments.videoId, video.id));
await db
  .delete(watchHistory)
  .where(and(eq(watchHistory.userId, owner.id), eq(watchHistory.videoId, video.id)));
await db
  .delete(subscriptions)
  .where(eq(subscriptions.channelId, channel.id));
await db.delete(videos).where(eq(videos.id, privateVideo.id));
await db.delete(videos).where(eq(videos.id, video.id));
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));

console.log(
  failures === 0
    ? "\nALL CHECKS PASSED"
    : `\n${failures} CHECK(S) FAILED`,
);
process.exit(failures === 0 ? 0 : 1);

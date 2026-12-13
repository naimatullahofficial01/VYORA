/**
 * Security and account-isolation verification.
 *
 * Proves that ownership checks hold across the API surface: a second account
 * can never read, mutate, delete, upload to, process, comment on, save or
 * playlist another account's private content, and anonymous callers are
 * rejected on every write.
 *
 * Run with: bun run verify:security
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, videos } from "@/lib/db/schema/app-schema";
import { POST as uploadPost } from "@/app/api/videos/route";
import {
  DELETE as videoDelete,
  GET as videoGet,
  PATCH as videoPatch,
} from "@/app/api/videos/[id]/route";
import { PUT as contentPut } from "@/app/api/videos/[id]/content/route";
import { POST as processPost } from "@/app/api/videos/[id]/process/route";
import {
  GET as commentsGet,
  POST as commentsPost,
} from "@/app/api/videos/[id]/comments/route";
import { POST as historyPost } from "@/app/api/videos/[id]/history/route";
import { GET as historyGet } from "@/app/api/history/route";
import { GET as savedGet, POST as savedPost } from "@/app/api/saved/route";
import { POST as playlistsPost } from "@/app/api/playlists/route";
import { PATCH as playlistPatch } from "@/app/api/playlists/[id]/route";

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

const OWNER_EMAIL = "verify-sec-owner@example.com";
const INTRUDER_EMAIL = "verify-sec-intruder@example.com";

// ---------- seed ----------
await db.delete(channels).where(eq(channels.handle, "verify-sec-owner"));
await db.delete(channels).where(eq(channels.handle, "verify-sec-intruder"));
await db.delete(users).where(eq(users.email, OWNER_EMAIL));
await db.delete(users).where(eq(users.email, INTRUDER_EMAIL));

const ownerSignup = await signUp(OWNER_EMAIL, "VerifyOwnerPass123!", "Owner");
const intruderSignup = await signUp(INTRUDER_EMAIL, "VerifyIntruderPass123!", "Intruder");
if (ownerSignup.status !== 200 || intruderSignup.status !== 200) {
  console.error("Could not create test sessions.");
  process.exit(1);
}
const ownerCookie = ownerSignup.cookie;
const intruderCookie = intruderSignup.cookie;

const owner = await db.query.user.findFirst({ where: eq(users.email, OWNER_EMAIL) });
const intruder = await db.query.user.findFirst({ where: eq(users.email, INTRUDER_EMAIL) });
if (!owner || !intruder) {
  console.error("Could not load test users.");
  process.exit(1);
}

const [ownerChannel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: "Security Owner", handle: "verify-sec-owner" })
  .returning();

const seeded = await db
  .insert(videos)
  .values([
    {
      channelId: ownerChannel.id,
      title: "Owner private video",
      visibility: "private",
      status: "ready",
      provider: "local",
    },
    {
      channelId: ownerChannel.id,
      title: "Owner public video",
      visibility: "public",
      status: "ready",
      provider: "local",
      publishedAt: new Date(),
    },
  ])
  .returning();

const privateVideo = seeded[0];
const publicVideo = seeded[1];

const videoParams = (id: string) => ({ params: Promise.resolve({ id }) });

// ---------- unauthenticated writes ----------
check(
  "anonymous PATCH video -> 401",
  (await videoPatch(request(`/api/videos/${privateVideo.id}`, { method: "PATCH", body: { title: "x" } }), videoParams(privateVideo.id))).status === 401,
);
check(
  "anonymous DELETE video -> 401",
  (await videoDelete(request(`/api/videos/${privateVideo.id}`, { method: "DELETE" }), videoParams(privateVideo.id))).status === 401,
);
check(
  "anonymous upload -> 401",
  (await uploadPost(request("/api/videos", { method: "POST", body: { title: "x" } }))).status === 401,
);
check(
  "anonymous comment -> 401",
  (await commentsPost(request(`/api/videos/${publicVideo.id}/comments`, { method: "POST", body: { body: "hi" } }), videoParams(publicVideo.id))).status === 401,
);
check(
  "anonymous history -> 401",
  (await historyGet(request("/api/history"))).status === 401,
);
check(
  "anonymous saved -> 401",
  (await savedGet(request("/api/saved"))).status === 401,
);

// ---------- read isolation ----------
const ownerReadsPrivate = await videoGet(request(`/api/videos/${privateVideo.id}`, { cookie: ownerCookie }), videoParams(privateVideo.id));
check("owner reads own private video -> 200", ownerReadsPrivate.status === 200, ownerReadsPrivate.status);

const intruderReadsPrivate = await videoGet(request(`/api/videos/${privateVideo.id}`, { cookie: intruderCookie }), videoParams(privateVideo.id));
check("intruder reads private video -> 404", intruderReadsPrivate.status === 404, intruderReadsPrivate.status);

const anonReadsPrivate = await videoGet(request(`/api/videos/${privateVideo.id}`), videoParams(privateVideo.id));
check("anonymous reads private video -> 404", anonReadsPrivate.status === 404, anonReadsPrivate.status);

const intruderReadsPublic = await videoGet(request(`/api/videos/${publicVideo.id}`, { cookie: intruderCookie }), videoParams(publicVideo.id));
check("intruder reads public video -> 200", intruderReadsPublic.status === 200, intruderReadsPublic.status);

const intruderReadsPrivateComments = await commentsGet(request(`/api/videos/${privateVideo.id}/comments`, { cookie: intruderCookie }), videoParams(privateVideo.id));
check("intruder lists private video comments -> 404", intruderReadsPrivateComments.status === 404, intruderReadsPrivateComments.status);

// ---------- write isolation ----------
const intruderPatch = await videoPatch(request(`/api/videos/${privateVideo.id}`, { method: "PATCH", cookie: intruderCookie, body: { title: "hijacked" } }), videoParams(privateVideo.id));
check("intruder PATCH owner video -> 404", intruderPatch.status === 404, intruderPatch.status);

const afterPatch = await db.query.videos.findFirst({ where: eq(videos.id, privateVideo.id) });
check("owner video title unchanged after intruder PATCH", afterPatch?.title === "Owner private video", afterPatch?.title);

const intruderDelete = await videoDelete(request(`/api/videos/${privateVideo.id}`, { method: "DELETE", cookie: intruderCookie }), videoParams(privateVideo.id));
check("intruder DELETE owner video -> 404", intruderDelete.status === 404, intruderDelete.status);
check(
  "owner video still exists after intruder DELETE",
  Boolean(await db.query.videos.findFirst({ where: eq(videos.id, privateVideo.id) })),
);

const intruderContent = await contentPut(
  new Request(`${BASE}/api/videos/${privateVideo.id}/content`, {
    method: "PUT",
    headers: { host: "localhost:4000", cookie: intruderCookie, "content-type": "application/octet-stream" },
    body: new Uint8Array([0, 1, 2, 3]),
  }),
  videoParams(privateVideo.id),
);
check("intruder uploads content to owner video -> 404", intruderContent.status === 404, intruderContent.status);

const intruderProcess = await processPost(request(`/api/videos/${privateVideo.id}/process`, { method: "POST", cookie: intruderCookie }), videoParams(privateVideo.id));
check("intruder triggers processing on owner video -> 404", intruderProcess.status === 404, intruderProcess.status);

const intruderComment = await commentsPost(request(`/api/videos/${privateVideo.id}/comments`, { method: "POST", cookie: intruderCookie, body: { body: "intruding" } }), videoParams(privateVideo.id));
check("intruder comments on private video -> 404", intruderComment.status === 404, intruderComment.status);

const intruderHistory = await historyPost(request(`/api/videos/${privateVideo.id}/history`, { method: "POST", cookie: intruderCookie, body: { positionSeconds: 1 } }), videoParams(privateVideo.id));
check("intruder records progress on private video -> 404", intruderHistory.status === 404, intruderHistory.status);

const intruderSave = await savedPost(request("/api/saved", { method: "POST", cookie: intruderCookie, body: { videoId: privateVideo.id } }));
check("intruder saves private video -> 404", intruderSave.status === 404, intruderSave.status);

// ---------- upload validation ----------
const invalidUpload = await uploadPost(request("/api/videos", { method: "POST", cookie: intruderCookie, body: { title: "", fileName: "" } }));
check("upload with empty title/fileName -> 400", invalidUpload.status === 400, invalidUpload.status);

const oversizedTitle = await uploadPost(
  request("/api/videos", {
    method: "POST",
    cookie: intruderCookie,
    body: { title: "x".repeat(121), fileName: "a.mp4", contentType: "video/mp4" },
  }),
);
check("upload with over-long title -> 400", oversizedTitle.status === 400, oversizedTitle.status);

const badFormat = await uploadPost(
  request("/api/videos", {
    method: "POST",
    cookie: intruderCookie,
    body: { title: "ok", fileName: "a.mp4", contentType: "video/mp4", format: "horizontal" },
  }),
);
check("upload with invalid format -> 400", badFormat.status === 400, badFormat.status);

// ---------- personal-list isolation ----------
await historyPost(request(`/api/videos/${publicVideo.id}/history`, { method: "POST", cookie: ownerCookie, body: { positionSeconds: 4 } }), videoParams(publicVideo.id));
await savedPost(request("/api/saved", { method: "POST", cookie: ownerCookie, body: { videoId: publicVideo.id } }));

const ownerHistory = (await (await historyGet(request("/api/history", { cookie: ownerCookie }))).json()) as { entries: { id: string }[] };
const intruderHistoryList = (await (await historyGet(request("/api/history", { cookie: intruderCookie }))).json()) as { entries: { id: string }[] };
check("owner history contains the watched video", ownerHistory.entries.some((row) => row.id === publicVideo.id), ownerHistory.entries.length);
check("intruder history does not contain owner activity", !intruderHistoryList.entries.some((row) => row.id === publicVideo.id), intruderHistoryList.entries.length);

const ownerSaved = (await (await savedGet(request("/api/saved", { cookie: ownerCookie }))).json()) as { videos: { id: string }[] };
const intruderSaved = (await (await savedGet(request("/api/saved", { cookie: intruderCookie }))).json()) as { videos: { id: string }[] };
check("owner saved list contains the saved video", ownerSaved.videos.some((row) => row.id === publicVideo.id), ownerSaved.videos.length);
check("intruder saved list stays empty", intruderSaved.videos.length === 0, intruderSaved.videos.length);

// ---------- playlist isolation ----------
const playlistResponse = await playlistsPost(
  request("/api/playlists", { method: "POST", cookie: ownerCookie, body: { title: "Owner list" } }),
);
const playlistBody = (await playlistResponse.json()) as { playlist?: { id: string } };
const playlistId = playlistBody.playlist?.id;
check("owner creates a playlist", playlistResponse.status === 201 && Boolean(playlistId), playlistResponse.status);

const intruderPlaylistPatch = await playlistPatch(
  request(`/api/playlists/${playlistId}`, { method: "PATCH", cookie: intruderCookie, body: { title: "hijacked" } }),
  { params: Promise.resolve({ id: playlistId ?? "" }) },
);
check("intruder PATCH owner playlist -> 404", intruderPlaylistPatch.status === 404, intruderPlaylistPatch.status);

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, ownerChannel.id));
await db.delete(users).where(eq(users.id, owner.id));
await db.delete(users).where(eq(users.id, intruder.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

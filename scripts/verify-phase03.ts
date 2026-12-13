/**
 * End-to-end verification for Phase 03: playlists and captions.
 *
 * Run with: bun run scripts/verify-phase03.ts
 *
 * Seeds a user, channel and video, exercises the playlist and caption routes
 * (calling the handlers directly), asserts status codes and payloads, then
 * removes everything it created.
 */
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { user as users } from "@/lib/db/schema/auth-schema";
import {
  channels,
  playlistVideos,
  playlists,
  videos,
  videoCaptions,
} from "@/lib/db/schema/app-schema";
import {
  getPlaylist,
  isVideoInPlaylist,
  listChannelPlaylists,
  listPlaylistVideos,
  listPublicChannelPlaylists,
  listVideoCaptions,
} from "@/lib/queries";

import { GET as playlistsGet, POST as playlistsPost } from "@/app/api/playlists/route";
import {
  DELETE as playlistDelete,
  GET as playlistGet,
  PATCH as playlistPatch,
} from "@/app/api/playlists/[id]/route";
import {
  DELETE as captionsDelete,
  GET as captionsGet,
  PUT as captionsPut,
} from "@/app/api/videos/[id]/captions/route";
import { GET as captionFileGet } from "@/app/api/videos/[id]/captions/[language]/route";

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
  options: {
    method?: string;
    cookie?: string;
    body?: unknown;
    raw?: string;
    contentType?: string;
  } = {},
) {
  const headers = new Headers({ host: "localhost:4000" });
  if (options.cookie) headers.set("cookie", options.cookie);
  if (options.raw !== undefined) {
    headers.set("content-type", options.contentType ?? "text/vtt");
  } else if (options.body !== undefined) {
    headers.set("content-type", "application/json");
  }
  return new Request(`${BASE}${path}`, {
    method: options.method ?? "GET",
    headers,
    body:
      options.raw !== undefined
        ? options.raw
        : options.body === undefined
          ? undefined
          : JSON.stringify(options.body),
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
await db.delete(channels).where(eq(channels.handle, "verify-phase03-channel"));
await db.delete(users).where(eq(users.email, "verify-phase03@example.com"));

const signup = await signUp(
  "verify-phase03@example.com",
  "VerifyPhase03Pass123!",
  "Phase Three",
);
if (signup.status !== 200) {
  console.error("Could not create test session.");
  process.exit(1);
}
const cookie = signup.cookie;

const owner = await db.query.user.findFirst({
  where: eq(users.email, "verify-phase03@example.com"),
});
if (!owner) {
  console.error("Could not load test user.");
  process.exit(1);
}

const [channel] = await db
  .insert(channels)
  .values({
    userId: owner.id,
    name: "Verify Phase Three",
    handle: "verify-phase03-channel",
  })
  .returning();

const [videoA] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Playlist first video",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
  })
  .returning();

const [videoB] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Playlist second video",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
  })
  .returning();

// ---------- playlists ----------
const anonymousCreate = await playlistsPost(
  request("/api/playlists", { method: "POST", body: { title: "Nope" } }),
);
check("creating a playlist requires a session", anonymousCreate.status === 401, anonymousCreate.status);

const create = await playlistsPost(
  request("/api/playlists", {
    method: "POST",
    cookie,
    body: { title: "Phase 03 playlist", description: "Testing", visibility: "public" },
  }),
);
check("POST playlist succeeds", create.status === 201, create.status);
const created = (await create.json()) as {
  playlist?: { id: string; title: string; visibility: string };
};
check("the playlist is returned", Boolean(created.playlist?.id), created);
const playlistId = created.playlist!.id;

const badCreate = await playlistsPost(
  request("/api/playlists", { method: "POST", cookie, body: { title: "" } }),
);
check("an empty title is rejected", badCreate.status === 400, badCreate.status);

const list = await playlistsGet(request("/api/playlists", { cookie }));
check("GET playlists succeeds", list.status === 200, list.status);
const listBody = (await list.json()) as { playlists?: { id: string }[] };
check(
  "the playlist is listed",
  (listBody.playlists ?? []).some((row) => row.id === playlistId),
  listBody,
);

const addA = await playlistPatch(
  request(`/api/playlists/${playlistId}`, {
    method: "PATCH",
    cookie,
    body: { addVideoId: videoA.id },
  }),
  { params: Promise.resolve({ id: playlistId }) },
);
check("adding a video succeeds", addA.status === 200, addA.status);
check("isVideoInPlaylist reflects the add", await isVideoInPlaylist(playlistId, videoA.id));

const addB = await playlistPatch(
  request(`/api/playlists/${playlistId}`, {
    method: "PATCH",
    cookie,
    body: { addVideoId: videoB.id },
  }),
  { params: Promise.resolve({ id: playlistId }) },
);
check("adding a second video succeeds", addB.status === 200, addB.status);

const items = await listPlaylistVideos(playlistId);
check("the playlist has two videos", items.length === 2, items.map((item) => item.id));
check(
  "videos keep insertion order",
  items[0]?.id === videoA.id && items[1]?.id === videoB.id,
  items.map((item) => item.id),
);

const reorder = await playlistPatch(
  request(`/api/playlists/${playlistId}`, {
    method: "PATCH",
    cookie,
    body: { reorderVideoId: videoB.id, direction: "up" },
  }),
  { params: Promise.resolve({ id: playlistId }) },
);
check("reordering succeeds", reorder.status === 200, reorder.status);
const reordered = await listPlaylistVideos(playlistId);
check(
  "the second video moved to the top",
  reordered[0]?.id === videoB.id,
  reordered.map((item) => item.id),
);

const rename = await playlistPatch(
  request(`/api/playlists/${playlistId}`, {
    method: "PATCH",
    cookie,
    body: { title: "Renamed playlist", visibility: "private" },
  }),
  { params: Promise.resolve({ id: playlistId }) },
);
check("renaming succeeds", rename.status === 200, rename.status);
const renamed = await getPlaylist(playlistId);
check("the title changed", renamed?.title === "Renamed playlist", renamed?.title);
check("the visibility changed", renamed?.visibility === "private", renamed?.visibility);

const anonymousDetail = await playlistGet(
  request(`/api/playlists/${playlistId}`),
  { params: Promise.resolve({ id: playlistId }) },
);
check("a private playlist is hidden from anonymous viewers", anonymousDetail.status === 404, anonymousDetail.status);

const ownerDetail = await playlistGet(
  request(`/api/playlists/${playlistId}`, { cookie }),
  { params: Promise.resolve({ id: playlistId }) },
);
check("the owner can read a private playlist", ownerDetail.status === 200, ownerDetail.status);

await playlistPatch(
  request(`/api/playlists/${playlistId}`, {
    method: "PATCH",
    cookie,
    body: { visibility: "public" },
  }),
  { params: Promise.resolve({ id: playlistId }) },
);
const publicDetail = await playlistGet(
  request(`/api/playlists/${playlistId}`),
  { params: Promise.resolve({ id: playlistId }) },
);
check("a public playlist is readable", publicDetail.status === 200, publicDetail.status);

const contains = await listChannelPlaylists(channel.id, videoA.id);
check(
  "listChannelPlaylists reports membership",
  contains.find((row) => row.id === playlistId)?.containsVideo === true,
  contains,
);

const publicLists = await listPublicChannelPlaylists(channel.id);
check(
  "public playlists are discoverable",
  publicLists.some((row) => row.id === playlistId),
  publicLists,
);

const remove = await playlistPatch(
  request(`/api/playlists/${playlistId}`, {
    method: "PATCH",
    cookie,
    body: { removeVideoId: videoA.id },
  }),
  { params: Promise.resolve({ id: playlistId }) },
);
check("removing a video succeeds", remove.status === 200, remove.status);
check("isVideoInPlaylist reflects the removal", !(await isVideoInPlaylist(playlistId, videoA.id)));

// ---------- captions ----------
const vtt = "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nHello from VYORA\n";

const anonymousUpload = await captionsPut(
  request(`/api/videos/${videoA.id}/captions?language=en&label=English`, {
    method: "PUT",
    raw: vtt,
  }),
  { params: Promise.resolve({ id: videoA.id }) },
);
check("uploading captions requires a session", anonymousUpload.status === 401, anonymousUpload.status);

const upload = await captionsPut(
  request(`/api/videos/${videoA.id}/captions?language=en&label=English`, {
    method: "PUT",
    cookie,
    raw: vtt,
  }),
  { params: Promise.resolve({ id: videoA.id }) },
);
check("PUT captions succeeds", upload.status === 200, upload.status);
const uploadBody = (await upload.json()) as { caption?: { language?: string } };
check("the caption is returned", uploadBody.caption?.language === "en", uploadBody);

const badUpload = await captionsPut(
  request(`/api/videos/${videoA.id}/captions?language=en&label=English`, {
    method: "PUT",
    cookie,
    raw: "not a vtt file",
  }),
  { params: Promise.resolve({ id: videoA.id }) },
);
check("non-WebVTT uploads are rejected", badUpload.status === 400, badUpload.status);

const captionList = await captionsGet(
  request(`/api/videos/${videoA.id}/captions`),
  { params: Promise.resolve({ id: videoA.id }) },
);
check("GET captions succeeds", captionList.status === 200, captionList.status);
const captionListBody = (await captionList.json()) as { captions?: { language: string }[] };
check(
  "the caption is listed",
  (captionListBody.captions ?? []).some((row) => row.language === "en"),
  captionListBody,
);

const dbCaptions = await listVideoCaptions(videoA.id);
check("listVideoCaptions returns the track", dbCaptions.length === 1, dbCaptions);

const serve = await captionFileGet(
  request(`/api/videos/${videoA.id}/captions/en.vtt`),
  { params: Promise.resolve({ id: videoA.id, language: "en.vtt" }) },
);
check("the caption file is served", serve.status === 200, serve.status);
check(
  "the caption file has a text/vtt content type",
  (serve.headers.get("content-type") ?? "").includes("text/vtt"),
  serve.headers.get("content-type"),
);
const servedBody = await serve.text();
check("the served file contains the cue", servedBody.includes("Hello from VYORA"), servedBody);

const removeCaption = await captionsDelete(
  request(`/api/videos/${videoA.id}/captions?language=en`, { method: "DELETE", cookie }),
  { params: Promise.resolve({ id: videoA.id }) },
);
check("DELETE captions succeeds", removeCaption.status === 200, removeCaption.status);
check("the caption row is gone", (await listVideoCaptions(videoA.id)).length === 0);

// ---------- delete playlist ----------
const deletePlaylist = await playlistDelete(
  request(`/api/playlists/${playlistId}`, { method: "DELETE", cookie }),
  { params: Promise.resolve({ id: playlistId }) },
);
check("DELETE playlist succeeds", deletePlaylist.status === 200, deletePlaylist.status);
check("the playlist is gone", (await getPlaylist(playlistId)) === null);

// ---------- cleanup ----------
await db.delete(videoCaptions).where(eq(videoCaptions.videoId, videoA.id));
await db.delete(playlistVideos).where(eq(playlistVideos.playlistId, playlistId));
await db.delete(playlists).where(eq(playlists.id, playlistId));
await db.delete(videos).where(and(eq(videos.channelId, channel.id)));
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));

console.log(
  failures === 0
    ? "\nALL CHECKS PASSED"
    : `\n${failures} CHECK(S) FAILED`,
);
process.exit(failures === 0 ? 0 : 1);

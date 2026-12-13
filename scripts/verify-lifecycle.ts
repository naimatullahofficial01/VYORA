/**
 * Verification for the video lifecycle: upload validation, source-file
 * validation, processing guards and retry after a failed transcode.
 *
 * Run with: bun run verify:lifecycle
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, videoAssets, videos } from "@/lib/db/schema/app-schema";
import { validateUpload, looksLikeVideo } from "@/lib/video/validation";
import { POST as uploadPost } from "@/app/api/videos/route";
import { PUT as contentPut } from "@/app/api/videos/[id]/content/route";
import { POST as processPost } from "@/app/api/videos/[id]/process/route";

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

// ---------- validation helpers ----------
check(
  "accepts a normal mp4 upload",
  validateUpload({ fileName: "clip.mp4", contentType: "video/mp4", sizeBytes: 1024 }) === null,
);
check(
  "accepts a webm upload with an empty content type",
  validateUpload({ fileName: "clip.webm", contentType: "", sizeBytes: 1024 }) === null,
);
check(
  "rejects a non-video extension",
  validateUpload({ fileName: "notes.txt", contentType: "text/plain" }) !== null,
);
check(
  "rejects a non-video content type",
  validateUpload({ fileName: "clip.mp4", contentType: "application/pdf" }) !== null,
);
check(
  "rejects files over the size limit",
  validateUpload({
    fileName: "clip.mp4",
    contentType: "video/mp4",
    sizeBytes: 3 * 1024 * 1024 * 1024,
  }) !== null,
);

const randomBytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
check("rejects arbitrary bytes as a video", looksLikeVideo(randomBytes) === false);

const fixturePath = "/tmp/test-video.mp4";
const hasFixture = existsSync(fixturePath);
if (hasFixture) {
  const fixture = await readFile(fixturePath);
  check("accepts a real mp4 header", looksLikeVideo(fixture) === true);
}

// ---------- seed ----------
const EMAIL = "verify-lifecycle@example.com";
await db.delete(channels).where(eq(channels.handle, "verify-lifecycle"));
await db.delete(users).where(eq(users.email, EMAIL));

const signup = await signUp(EMAIL, "VerifyLifecycle123!", "Lifecycle");
if (signup.status !== 200) {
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
  .values({ userId: owner.id, name: "Lifecycle", handle: "verify-lifecycle" })
  .returning();

// ---------- upload endpoint validation ----------
const badExtension = await uploadPost(
  request("/api/videos", {
    method: "POST",
    cookie: signup.cookie,
    body: { title: "Notes", fileName: "notes.txt", contentType: "text/plain" },
  }),
);
check("upload rejects a .txt file", badExtension.status === 400, badExtension.status);

const oversized = await uploadPost(
  request("/api/videos", {
    method: "POST",
    cookie: signup.cookie,
    body: {
      title: "Huge",
      fileName: "huge.mp4",
      contentType: "video/mp4",
      sizeBytes: 3 * 1024 * 1024 * 1024,
    },
  }),
);
check("upload rejects an oversized file", oversized.status === 400, oversized.status);

// ---------- processing guards ----------
const [uploadingVideo] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Still uploading",
    status: "uploading",
    provider: "local",
  })
  .returning();

const uploadingProcess = await processPost(
  request(`/api/videos/${uploadingVideo.id}/process`, { method: "POST", cookie: signup.cookie }),
  { params: Promise.resolve({ id: uploadingVideo.id }) },
);
check("processing an unfinished upload -> 409", uploadingProcess.status === 409, uploadingProcess.status);

const [missingSource] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Missing source",
    status: "failed",
    provider: "local",
  })
  .returning();

const missingProcess = await processPost(
  request(`/api/videos/${missingSource.id}/process`, { method: "POST", cookie: signup.cookie }),
  { params: Promise.resolve({ id: missingSource.id }) },
);
check("processing a video with no source -> 409", missingProcess.status === 409, missingProcess.status);
const missingRow = await db.query.videos.findFirst({ where: eq(videos.id, missingSource.id) });
check("missing-source failure is recorded", Boolean(missingRow?.errorMessage), missingRow?.errorMessage);

// ---------- content validation ----------
const [target] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Retry target",
    status: "processing",
    provider: "local",
  })
  .returning();

const badContent = await contentPut(
  new Request(`${BASE}/api/videos/${target.id}/content`, {
    method: "PUT",
    headers: {
      host: "localhost:4000",
      cookie: signup.cookie,
      "content-type": "application/octet-stream",
    },
    body: randomBytes,
  }),
  { params: Promise.resolve({ id: target.id }) },
);
check("content upload rejects non-video bytes", badContent.status === 400, badContent.status);
const failedRow = await db.query.videos.findFirst({ where: eq(videos.id, target.id) });
check("invalid content marks the video failed", failedRow?.status === "failed", failedRow?.status);
check(
  "invalid content records an error message",
  failedRow?.errorMessage === "The uploaded file is not a valid video.",
  failedRow?.errorMessage,
);

// ---------- retry after failure ----------
if (hasFixture) {
  const fixture = await readFile(fixturePath);
  const goodContent = await contentPut(
    new Request(`${BASE}/api/videos/${target.id}/content`, {
      method: "PUT",
      headers: {
        host: "localhost:4000",
        cookie: signup.cookie,
        "content-type": "video/mp4",
      },
      body: new Uint8Array(fixture),
    }),
    { params: Promise.resolve({ id: target.id }) },
  );
  check("re-uploading a valid source succeeds", goodContent.status === 200, goodContent.status);

  const retried = await processPost(
    request(`/api/videos/${target.id}/process`, { method: "POST", cookie: signup.cookie }),
    { params: Promise.resolve({ id: target.id }) },
  );
  check("retry processes a previously failed video", retried.status === 200, retried.status);

  const readyRow = await db.query.videos.findFirst({ where: eq(videos.id, target.id) });
  check("retry ends with status ready", readyRow?.status === "ready", readyRow?.status);
  check("retry sets a playback URL", Boolean(readyRow?.playbackUrl), readyRow?.playbackUrl);
  check("retry clears the error message", readyRow?.errorMessage === null, readyRow?.errorMessage);

  const assets = await db.select().from(videoAssets).where(eq(videoAssets.videoId, target.id));
  check("retry writes rendition assets", assets.some((asset) => asset.kind === "rendition"), assets.length);
} else {
  console.log("SKIP retry end-to-end (no /tmp/test-video.mp4 fixture)");
}

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

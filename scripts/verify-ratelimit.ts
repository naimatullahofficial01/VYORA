/**
 * Verification for write-endpoint rate limiting.
 *
 * Run with: bun run verify:ratelimit
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, videos } from "@/lib/db/schema/app-schema";
import {
  RATE_LIMITS,
  rateLimit,
  resetRateLimits,
} from "@/lib/rate-limit";
import { POST as uploadPost } from "@/app/api/videos/route";
import { POST as commentsPost } from "@/app/api/videos/[id]/comments/route";
import { POST as playlistsPost } from "@/app/api/playlists/route";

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

// ---------- limiter unit behaviour ----------
resetRateLimits();
const config = { limit: 3, windowMs: 1000 };
const now = 1_000_000;
const results = [0, 1, 2, 3].map(() => rateLimit("unit:key", config, now));
check("allows requests up to the limit", results.slice(0, 3).every((r) => r.ok), results.map((r) => r.ok));
check("blocks the request over the limit", results[3]?.ok === false, results[3]);
check("reports remaining hits", results[2]?.remaining === 0, results[2]?.remaining);
check(
  "reports retry-after seconds",
  results[3]?.retryAfterSeconds === 1,
  results[3]?.retryAfterSeconds,
);
check(
  "allows again after the window",
  rateLimit("unit:key", config, now + 1001).ok === true,
);
check(
  "tracks keys independently",
  rateLimit("unit:other", config, now).ok === true,
);

// ---------- seed ----------
const EMAIL_A = "verify-rl-a@example.com";
const EMAIL_B = "verify-rl-b@example.com";
await db.delete(channels).where(eq(channels.handle, "verify-rl-channel"));
for (const email of [EMAIL_A, EMAIL_B]) {
  await db.delete(users).where(eq(users.email, email));
}

const signupA = await signUp(EMAIL_A, "VerifyRateLimit123!", "Rate A");
const signupB = await signUp(EMAIL_B, "VerifyRateLimit123!", "Rate B");
if (signupA.status !== 200 || signupB.status !== 200) {
  console.error("Could not create test sessions.");
  process.exit(1);
}

const [ownerA, ownerB] = await Promise.all([
  db.query.user.findFirst({ where: eq(users.email, EMAIL_A) }),
  db.query.user.findFirst({ where: eq(users.email, EMAIL_B) }),
]);
if (!ownerA || !ownerB) {
  console.error("Could not load test users.");
  process.exit(1);
}

const [channel] = await db
  .insert(channels)
  .values({ userId: ownerA.id, name: "Rate Channel", handle: "verify-rl-channel" })
  .returning();

const [video] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Rate limit fixture",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
  })
  .returning();

const params = { params: Promise.resolve({ id: video.id }) };

// ---------- upload limit ----------
resetRateLimits();
const uploadStatuses: number[] = [];
for (let index = 0; index < RATE_LIMITS.upload.limit; index += 1) {
  const response = await uploadPost(
    request("/api/videos", { method: "POST", cookie: signupA.cookie, body: { title: "" } }),
  );
  uploadStatuses.push(response.status);
}
const uploadBlocked = await uploadPost(
  request("/api/videos", { method: "POST", cookie: signupA.cookie, body: { title: "" } }),
);
check(
  "upload allows requests under the limit (400 validation, not 429)",
  uploadStatuses.every((status) => status === 400),
  uploadStatuses,
);
check("upload returns 429 over the limit", uploadBlocked.status === 429, uploadBlocked.status);
check(
  "429 response carries retry-after",
  Number(uploadBlocked.headers.get("retry-after")) > 0,
  uploadBlocked.headers.get("retry-after"),
);
check(
  "429 response reports the limit",
  uploadBlocked.headers.get("x-ratelimit-limit") === String(RATE_LIMITS.upload.limit),
  uploadBlocked.headers.get("x-ratelimit-limit"),
);

// ---------- comment limit is per account ----------
resetRateLimits();
const commentStatuses: number[] = [];
for (let index = 0; index < RATE_LIMITS.comment.limit; index += 1) {
  const response = await commentsPost(
    request(`/api/videos/${video.id}/comments`, {
      method: "POST",
      cookie: signupA.cookie,
      body: { body: `comment ${index}` },
    }),
    params,
  );
  commentStatuses.push(response.status);
}
check(
  "comments succeed under the limit",
  commentStatuses.every((status) => status === 200),
  commentStatuses,
);

const commentBlocked = await commentsPost(
  request(`/api/videos/${video.id}/comments`, {
    method: "POST",
    cookie: signupA.cookie,
    body: { body: "one too many" },
  }),
  params,
);
check("comments return 429 over the limit", commentBlocked.status === 429, commentBlocked.status);

const otherUserComment = await commentsPost(
  request(`/api/videos/${video.id}/comments`, {
    method: "POST",
    cookie: signupB.cookie,
    body: { body: "different account" },
  }),
  params,
);
check(
  "a different account is not rate limited",
  otherUserComment.status === 200,
  otherUserComment.status,
);

// ---------- playlist limit ----------
resetRateLimits();
for (let index = 0; index < RATE_LIMITS.playlist.limit; index += 1) {
  await playlistsPost(
    request("/api/playlists", {
      method: "POST",
      cookie: signupA.cookie,
      body: { title: `List ${index}` },
    }),
  );
}
const playlistBlocked = await playlistsPost(
  request("/api/playlists", {
    method: "POST",
    cookie: signupA.cookie,
    body: { title: "Too many" },
  }),
);
check("playlist creation returns 429 over the limit", playlistBlocked.status === 429, playlistBlocked.status);

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, channel.id));
for (const account of [ownerA, ownerB]) {
  await db.delete(users).where(eq(users.id, account.id));
}

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

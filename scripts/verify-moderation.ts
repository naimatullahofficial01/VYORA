/**
 * Verification for comment moderation: held comments, reports, auto-hold,
 * creator approval/removal and moderation queue counts.
 *
 * Run with: bun run verify:moderation
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, comments, videos } from "@/lib/db/schema/app-schema";
import {
  countModerationQueue,
  getStudioStats,
  listModerationComments,
} from "@/lib/queries";
import { PATCH as channelPatch } from "@/app/api/channels/me/route";
import {
  GET as commentsGet,
  POST as commentsPost,
} from "@/app/api/videos/[id]/comments/route";
import {
  DELETE as commentDelete,
  PATCH as commentPatch,
} from "@/app/api/comments/[id]/route";
import { POST as reportPost } from "@/app/api/comments/[id]/report/route";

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

const EMAILS = {
  owner: "verify-mod-owner@example.com",
  author: "verify-mod-author@example.com",
  r1: "verify-mod-r1@example.com",
  r2: "verify-mod-r2@example.com",
};

for (const email of Object.values(EMAILS)) {
  await db.delete(users).where(eq(users.email, email));
}

const signups: Record<string, { status: number; cookie: string }> = {};
for (const [key, email] of Object.entries(EMAILS)) {
  signups[key] = await signUp(email, "VerifyModeration123!", key);
  if (signups[key].status !== 200) {
    console.error(`Could not create ${email}.`);
    process.exit(1);
  }
}

const accounts: Record<string, { id: string }> = {};
for (const [key, email] of Object.entries(EMAILS)) {
  const row = await db.query.user.findFirst({ where: eq(users.email, email) });
  if (!row) {
    console.error(`Could not load ${email}.`);
    process.exit(1);
  }
  accounts[key] = row;
}

const [channel] = await db
  .insert(channels)
  .values({ userId: accounts.owner.id, name: "Mod", handle: "verify-mod-owner" })
  .returning();

const [video] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Moderation fixture",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
  })
  .returning();

const params = { params: Promise.resolve({ id: video.id }) };
const commentParams = (id: string) => ({ params: Promise.resolve({ id }) });

async function postComment(cookie: string, body: string) {
  const response = await commentsPost(
    request(`/api/videos/${video.id}/comments`, { method: "POST", cookie, body: { body } }),
    params,
  );
  return { status: response.status, payload: await response.json() };
}

async function listComments(cookie?: string) {
  const response = await commentsGet(
    request(`/api/videos/${video.id}/comments`, { cookie }),
    params,
  );
  const payload = (await response.json()) as {
    comments: { id: string; body: string; status: string }[];
  };
  return { status: response.status, comments: payload.comments ?? [] };
}

// ---------- comment hold setting ----------
const holdResponse = await channelPatch(
  request("/api/channels/me", {
    method: "PATCH",
    cookie: signups.owner.cookie,
    body: { commentHold: true },
  }),
);
check("owner enables comment hold", holdResponse.status === 200, holdResponse.status);

const held = await postComment(signups.author.cookie, "A held comment");
check("new viewer comment is held", held.payload.comment?.status === "held", held.payload.comment?.status);

const ownerComment = await postComment(signups.owner.cookie, "Owner comment");
check(
  "owner comments are published even with hold on",
  ownerComment.payload.comment?.status === "published",
  ownerComment.payload.comment?.status,
);

const anonList = await listComments();
check(
  "anonymous viewers cannot see held comments",
  !anonList.comments.some((row) => row.id === held.payload.comment.id),
  anonList.comments.map((row) => row.body),
);

const authorList = await listComments(signups.author.cookie);
check(
  "the author can see their own held comment",
  authorList.comments.some((row) => row.id === held.payload.comment.id),
  authorList.comments.map((row) => row.body),
);

const otherList = await listComments(signups.r1.cookie);
check(
  "other viewers cannot see held comments",
  !otherList.comments.some((row) => row.id === held.payload.comment.id),
);

const ownerList = await listComments(signups.owner.cookie);
check(
  "the channel owner sees held comments",
  ownerList.comments.some((row) => row.id === held.payload.comment.id),
);

// ---------- reports ----------
const published = await postComment(signups.author.cookie, "A published comment");
// publish it so reports behave like the public path
await commentPatch(
  request(`/api/comments/${published.payload.comment.id}`, {
    method: "PATCH",
    cookie: signups.owner.cookie,
    body: { status: "published" },
  }),
  commentParams(published.payload.comment.id),
);

const selfReport = await reportPost(
  request(`/api/comments/${published.payload.comment.id}/report`, {
    method: "POST",
    cookie: signups.author.cookie,
    body: { reason: "self" },
  }),
  commentParams(published.payload.comment.id),
);
check("authors cannot report their own comment", selfReport.status === 400, selfReport.status);

const anonReport = await reportPost(
  request(`/api/comments/${published.payload.comment.id}/report`, {
    method: "POST",
    body: {},
  }),
  commentParams(published.payload.comment.id),
);
check("anonymous reporting -> 401", anonReport.status === 401, anonReport.status);

const firstReport = await reportPost(
  request(`/api/comments/${published.payload.comment.id}/report`, {
    method: "POST",
    cookie: signups.r1.cookie,
    body: { reason: "spam" },
  }),
  commentParams(published.payload.comment.id),
);
const firstBody = (await firstReport.json()) as { reportedCount: number; status: string };
check("first report is recorded", firstReport.status === 200 && firstBody.reportedCount === 1, firstBody);
check("one report does not hold the comment", firstBody.status === "published", firstBody.status);

const duplicateReport = await reportPost(
  request(`/api/comments/${published.payload.comment.id}/report`, {
    method: "POST",
    cookie: signups.r1.cookie,
    body: { reason: "again" },
  }),
  commentParams(published.payload.comment.id),
);
check("duplicate reports are rejected", duplicateReport.status === 409, duplicateReport.status);

const secondReport = await reportPost(
  request(`/api/comments/${published.payload.comment.id}/report`, {
    method: "POST",
    cookie: signups.r2.cookie,
    body: { reason: "abuse" },
  }),
  commentParams(published.payload.comment.id),
);
const secondBody = (await secondReport.json()) as { reportedCount: number; status: string };
check("second report increments the count", secondBody.reportedCount === 2, secondBody);

const thirdReport = await reportPost(
  request(`/api/comments/${published.payload.comment.id}/report`, {
    method: "POST",
    cookie: signups.owner.cookie,
    body: { reason: "moderator" },
  }),
  commentParams(published.payload.comment.id),
);
const thirdBody = (await thirdReport.json()) as { reportedCount: number; status: string };
check("third report auto-holds the comment", thirdBody.status === "held", thirdBody);

// ---------- moderation actions ----------
const queue = await listModerationComments(channel.id);
check(
  "moderation queue lists held and reported comments",
  queue.some((row) => row.id === published.payload.comment.id) &&
    queue.some((row) => row.id === held.payload.comment.id),
  queue.map((row) => row.body),
);
check(
  "queue is ordered by report count",
  queue[0]?.id === published.payload.comment.id,
  queue.map((row) => `${row.body}:${row.reportedCount}`),
);
check("queue exposes video and author context", queue[0]?.videoTitle === "Moderation fixture" && Boolean(queue[0]?.authorName), queue[0]);

const queueCount = await countModerationQueue(channel.id);
check("moderation queue count matches", queueCount >= 2, queueCount);

const intruderApprove = await commentPatch(
  request(`/api/comments/${held.payload.comment.id}`, {
    method: "PATCH",
    cookie: signups.r1.cookie,
    body: { status: "published" },
  }),
  commentParams(held.payload.comment.id),
);
check("non-owners cannot moderate", intruderApprove.status === 404, intruderApprove.status);

const approve = await commentPatch(
  request(`/api/comments/${held.payload.comment.id}`, {
    method: "PATCH",
    cookie: signups.owner.cookie,
    body: { status: "published" },
  }),
  commentParams(held.payload.comment.id),
);
check("owner approves a held comment", approve.status === 200, approve.status);

const afterApprove = await listComments();
check(
  "approved comments become public",
  afterApprove.comments.some((row) => row.id === held.payload.comment.id),
  afterApprove.comments.map((row) => row.body),
);

const ownerDeleteOther = await commentDelete(
  request(`/api/comments/${published.payload.comment.id}`, {
    method: "DELETE",
    cookie: signups.owner.cookie,
  }),
  commentParams(published.payload.comment.id),
);
check("owner can delete a viewer comment", ownerDeleteOther.status === 200, ownerDeleteOther.status);

const intruderDelete = await commentDelete(
  request(`/api/comments/${held.payload.comment.id}`, {
    method: "DELETE",
    cookie: signups.r2.cookie,
  }),
  commentParams(held.payload.comment.id),
);
check("unrelated users cannot delete comments", intruderDelete.status === 404, intruderDelete.status);

// ---------- analytics ----------
await commentPatch(
  request(`/api/comments/${held.payload.comment.id}`, {
    method: "PATCH",
    cookie: signups.owner.cookie,
    body: { status: "removed" },
  }),
  commentParams(held.payload.comment.id),
);
const stats = await getStudioStats(channel.id);
const row = stats.find((entry) => entry.id === video.id);
check(
  "studio comment counts ignore removed comments",
  row?.comments === 1,
  row?.comments,
);

const remaining = await db.select().from(comments).where(eq(comments.videoId, video.id));
check("removed comments stay in the database", remaining.some((entry) => entry.id === held.payload.comment.id), remaining.length);

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, channel.id));
for (const account of Object.values(accounts)) {
  await db.delete(users).where(eq(users.id, account.id));
}

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

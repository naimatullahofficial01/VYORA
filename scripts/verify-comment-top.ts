/**
 * Verification for "Top" comment sorting: roots are ordered by like count then
 * recency, replies stay oldest-first, and the API accepts the sort parameter.
 *
 * Run with: bun run verify:comment-top
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import {
  channels,
  commentLikes,
  comments,
  videos,
} from "@/lib/db/schema/app-schema";
import { listVideoCommentsPage } from "@/lib/queries";
import { GET as commentsGet } from "@/app/api/videos/[id]/comments/route";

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
  const cookie = (response.headers.getSetCookie?.() ?? [])
    .map((value) => value.split(";")[0])
    .filter((value) => value.includes("session_token"))
    .join("; ");
  return { status: response.status, cookie };
}

const OWNER_EMAIL = "verify-comment-top-owner@example.com";
const LIKER_A = "verify-comment-top-a@example.com";
const LIKER_B = "verify-comment-top-b@example.com";
const LIKER_C = "verify-comment-top-c@example.com";

for (const email of [OWNER_EMAIL, LIKER_A, LIKER_B, LIKER_C]) {
  await db.delete(users).where(eq(users.email, email));
}

const ownerSignUp = await signUp(OWNER_EMAIL, "VerifyCommentTop123!", "Owner");
const a = await signUp(LIKER_A, "VerifyCommentTop123!", "A");
const b = await signUp(LIKER_B, "VerifyCommentTop123!", "B");
const c = await signUp(LIKER_C, "VerifyCommentTop123!", "C");
if (
  ownerSignUp.status !== 200 ||
  a.status !== 200 ||
  b.status !== 200 ||
  c.status !== 200
) {
  console.error("Could not create test sessions.");
  process.exit(1);
}

const [ownerRow, likerARow, likerBRow, likerCRow] = await Promise.all(
  [OWNER_EMAIL, LIKER_A, LIKER_B, LIKER_C].map((email) =>
    db.query.user.findFirst({ where: eq(users.email, email) }),
  ),
);
if (!ownerRow || !likerARow || !likerBRow || !likerCRow) {
  console.error("Could not load test users.");
  process.exit(1);
}
const owner = ownerRow;
const likerA = likerARow;
const likerB = likerBRow;
const likerC = likerCRow;

const [channel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: "Comment Top", handle: "verify-comment-top" })
  .returning();

const [video] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Comment top fixture",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
  })
  .returning();

const now = Date.now();
async function addComment(body: string, offsetMs: number) {
  const [row] = await db
    .insert(comments)
    .values({
      videoId: video.id,
      authorId: owner.id,
      body,
      status: "published",
      createdAt: new Date(now + offsetMs),
      updatedAt: new Date(now + offsetMs),
    })
    .returning({ id: comments.id });
  return row.id;
}

const oldPopular = await addComment("Old but loved", 0);
const newQuiet = await addComment("New but quiet", 10_000);
const midTied = await addComment("Tied with old", 5_000);
const newestPopular = await addComment("New and loved", 20_000);

await db.insert(commentLikes).values([
  { commentId: oldPopular, userId: likerA.id },
  { commentId: oldPopular, userId: likerB.id },
  { commentId: oldPopular, userId: likerC.id },
  { commentId: newestPopular, userId: likerA.id },
  { commentId: newestPopular, userId: likerB.id },
  { commentId: newestPopular, userId: likerC.id },
  { commentId: midTied, userId: likerA.id },
]);

await db.insert(comments).values([
  {
    videoId: video.id,
    authorId: owner.id,
    parentId: oldPopular,
    body: "Reply 1",
    status: "published",
    createdAt: new Date(now + 1000),
    updatedAt: new Date(now + 1000),
  },
  {
    videoId: video.id,
    authorId: owner.id,
    parentId: oldPopular,
    body: "Reply 2",
    status: "published",
    createdAt: new Date(now + 2000),
    updatedAt: new Date(now + 2000),
  },
]);

const page = await listVideoCommentsPage({
  videoId: video.id,
  viewerId: null,
  isOwner: false,
  sort: "top",
});

const roots = page.comments.filter((row) => !row.parentId);
check("sort is echoed as top", page.sort === "top", page.sort);
check(
  "highest like count first",
  roots[0]?.id === newestPopular,
  roots.map((row) => row.body),
);
check(
  "ties break by recency",
  roots[1]?.id === oldPopular,
  roots.map((row) => row.body),
);
check(
  "low-like older comment precedes zero-like newest",
  roots[2]?.id === midTied && roots[3]?.id === newQuiet,
  roots.map((row) => row.body),
);
check(
  "replies remain oldest-first",
  page.comments
    .filter((row) => row.parentId === oldPopular)
    .map((row) => row.body)
    .join() === "Reply 1,Reply 2",
  page.comments.filter((row) => row.parentId === oldPopular).map((row) => row.body),
);

const response = await commentsGet(
  new Request(`${BASE}/api/videos/${video.id}/comments?sort=top`, {
    headers: { host: "localhost:4000" },
  }),
  { params: Promise.resolve({ id: video.id }) },
);
const body = (await response.json()) as {
  sort?: string;
  comments?: { id: string; parentId: string | null }[];
};
check("API accepts sort=top", response.status === 200 && body.sort === "top", body.sort);
check(
  "API returns the top comment first",
  body.comments?.filter((row) => !row.parentId)[0]?.id === newestPopular,
  body.comments?.slice(0, 2),
);

await db.delete(channels).where(eq(channels.id, channel.id));
for (const user of [owner, likerA, likerB, likerC]) {
  await db.delete(users).where(eq(users.id, user.id));
}

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

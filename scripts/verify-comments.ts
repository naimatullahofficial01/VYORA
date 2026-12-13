/**
 * Verification for comment pagination and sorting: root pagination, reply
 * attachment, totals, visibility rules and sort order.
 *
 * Run with: bun run verify:comments
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, comments, videos } from "@/lib/db/schema/app-schema";
import {
  COMMENT_PAGE_SIZE,
  listVideoCommentsPage,
} from "@/lib/queries";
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

function getComments(videoId: string, query = "", cookie?: string) {
  const headers = new Headers({ host: "localhost:4000" });
  if (cookie) headers.set("cookie", cookie);
  return commentsGet(
    new Request(`${BASE}/api/videos/${videoId}/comments${query}`, { headers }),
    { params: Promise.resolve({ id: videoId }) },
  );
}

// ---------- seed ----------
const OWNER_EMAIL = "verify-comments-owner@example.com";
const AUTHOR_EMAIL = "verify-comments-author@example.com";

await db.delete(users).where(eq(users.email, OWNER_EMAIL));
await db.delete(users).where(eq(users.email, AUTHOR_EMAIL));

const ownerSignUp = await signUp(OWNER_EMAIL, "VerifyCommentsPass123!", "Owner");
const authorSignUp = await signUp(AUTHOR_EMAIL, "VerifyCommentsPass123!", "Author");
if (ownerSignUp.status !== 200 || authorSignUp.status !== 200) {
  console.error("Could not create test sessions.");
  process.exit(1);
}
const owner = await db.query.user.findFirst({ where: eq(users.email, OWNER_EMAIL) });
const author = await db.query.user.findFirst({ where: eq(users.email, AUTHOR_EMAIL) });
if (!owner || !author) {
  console.error("Could not load test users.");
  process.exit(1);
}

const [channel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: "Comments", handle: "verify-comments" })
  .returning();

const [video] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Comment pagination fixture",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
  })
  .returning();

const base = Date.now();
const rootIds: string[] = [];
for (let i = 0; i < 25; i += 1) {
  const [row] = await db
    .insert(comments)
    .values({
      videoId: video.id,
      authorId: author.id,
      body: `Root ${i}`,
      status: "published",
      createdAt: new Date(base + i * 1000),
      updatedAt: new Date(base + i * 1000),
    })
    .returning({ id: comments.id });
  rootIds.push(row.id);
}

await db.insert(comments).values([
  {
    videoId: video.id,
    authorId: author.id,
    parentId: rootIds[0],
    body: "Reply A",
    status: "published",
    createdAt: new Date(base + 60_000),
    updatedAt: new Date(base + 60_000),
  },
  {
    videoId: video.id,
    authorId: owner.id,
    parentId: rootIds[0],
    body: "Reply B",
    status: "published",
    createdAt: new Date(base + 61_000),
    updatedAt: new Date(base + 61_000),
  },
]);

await db.insert(comments).values({
  videoId: video.id,
  authorId: author.id,
  body: "Held comment",
  status: "held",
  createdAt: new Date(base + 10_000_000),
  updatedAt: new Date(base + 10_000_000),
});

// ---------- page size ----------
const firstPage = await listVideoCommentsPage({
  videoId: video.id,
  viewerId: null,
  isOwner: false,
  sort: "newest",
});
const firstRoots = firstPage.comments.filter((c) => !c.parentId);
check("default page returns the page size of roots", firstRoots.length === COMMENT_PAGE_SIZE, firstRoots.length);
check("page reports more pages", firstPage.hasMore === true, firstPage.hasMore);
check("next offset advances by roots returned", firstPage.nextOffset === COMMENT_PAGE_SIZE, firstPage.nextOffset);
check("newest sort returns the newest root first", firstRoots[0]?.body === "Root 24", firstRoots[0]?.body);
check(
  "newest page roots are in descending created order",
  firstRoots.every(
    (c, i) => i === 0 || c.createdAt <= firstRoots[i - 1].createdAt,
  ),
  firstRoots.map((c) => c.body),
);

const oldestPage = await listVideoCommentsPage({
  videoId: video.id,
  viewerId: null,
  isOwner: false,
  sort: "oldest",
});
const oldestRoots = oldestPage.comments.filter((c) => !c.parentId);
check("oldest sort returns the first root first", oldestRoots[0]?.body === "Root 0", oldestRoots[0]?.body);

const secondPage = await listVideoCommentsPage({
  videoId: video.id,
  viewerId: null,
  isOwner: false,
  sort: "newest",
  offset: firstPage.nextOffset,
});
const secondRoots = secondPage.comments.filter((c) => !c.parentId);
check("second page has the remaining roots", secondRoots.length === 5, secondRoots.length);
check("second page has no more", secondPage.hasMore === false, secondPage.hasMore);

const seen = new Set([...firstRoots, ...secondRoots].map((c) => c.id));
check("pagination returns every root exactly once", seen.size === 25, seen.size);

// ---------- replies ----------
const oldestWithReplies = await listVideoCommentsPage({
  videoId: video.id,
  viewerId: null,
  isOwner: false,
  sort: "oldest",
});
const attachedReplies = oldestWithReplies.comments.filter(
  (c) => c.parentId === rootIds[0],
);
check("replies attach to the root on the page", attachedReplies.length === 2, attachedReplies.length);
check(
  "replies are ordered oldest first",
  attachedReplies[0]?.body === "Reply A" && attachedReplies[1]?.body === "Reply B",
  attachedReplies.map((r) => r.body),
);
check(
  "total counts roots and replies",
  oldestWithReplies.total === 27,
  oldestWithReplies.total,
);

const page2Replies = secondPage.comments.filter((c) => c.parentId);
check(
  "replies attach when their root lands on a later page",
  page2Replies.length === 2 && secondRoots.some((c) => c.id === rootIds[0]),
  page2Replies.length,
);

// ---------- visibility ----------
const anonymous = await listVideoCommentsPage({
  videoId: video.id,
  viewerId: null,
  isOwner: false,
});
check(
  "held comments are hidden from anonymous viewers",
  !anonymous.comments.some((c) => c.body === "Held comment") && anonymous.total === 27,
  anonymous.total,
);

const authorView = await listVideoCommentsPage({
  videoId: video.id,
  viewerId: author.id,
  isOwner: false,
});
check(
  "held comments are visible to their author",
  authorView.comments.some((c) => c.body === "Held comment") && authorView.total === 28,
  authorView.total,
);

const ownerView = await listVideoCommentsPage({
  videoId: video.id,
  viewerId: owner.id,
  isOwner: true,
});
check(
  "held comments are visible to the channel owner",
  ownerView.comments.some((c) => c.body === "Held comment"),
);

// ---------- limits ----------
const clampedLow = await listVideoCommentsPage({
  videoId: video.id,
  viewerId: null,
  isOwner: false,
  limit: 0,
});
check("limit below one is clamped up", clampedLow.comments.filter((c) => !c.parentId).length === 1);

const clampedHigh = await listVideoCommentsPage({
  videoId: video.id,
  viewerId: null,
  isOwner: false,
  limit: 5000,
});
check(
  "limit above the cap is clamped down",
  clampedHigh.comments.filter((c) => !c.parentId).length === 25,
  clampedHigh.comments.filter((c) => !c.parentId).length,
);

const negativeOffset = await listVideoCommentsPage({
  videoId: video.id,
  viewerId: null,
  isOwner: false,
  offset: -10,
});
check("negative offset is treated as zero", negativeOffset.nextOffset === COMMENT_PAGE_SIZE, negativeOffset.nextOffset);

// ---------- route ----------
const routeResponse = await getComments(video.id, "?sort=oldest&limit=10");
const routeBody = (await routeResponse.json()) as {
  comments: { body: string; parentId: string | null }[];
  total: number;
  hasMore: boolean;
  sort: string;
};
check("route returns 200", routeResponse.status === 200, routeResponse.status);
check("route honours the sort parameter", routeBody.sort === "oldest", routeBody.sort);
check("route honours the limit parameter", routeBody.comments.filter((c) => !c.parentId).length === 10, routeBody.comments.length);
check("route reports the total", routeBody.total === 27, routeBody.total);
check("route reports hasMore", routeBody.hasMore === true, routeBody.hasMore);

const badLimit = await getComments(video.id, "?limit=abc&offset=xyz");
const badBody = (await badLimit.json()) as { comments: { parentId: string | null }[] };
check(
  "invalid pagination parameters fall back to defaults",
  badLimit.status === 200 && badBody.comments.filter((c) => !c.parentId).length === COMMENT_PAGE_SIZE,
  badLimit.status,
);

const missing = await getComments("00000000-0000-0000-0000-000000000000");
check("unknown video is a 404", missing.status === 404, missing.status);

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));
await db.delete(users).where(eq(users.id, author.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

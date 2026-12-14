/**
 * Verification for comment likes: liking, unliking, idempotency, per-viewer
 * state, authentication and visibility rules.
 *
 * Run with: bun run verify:comment-likes
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, comments, videos } from "@/lib/db/schema/app-schema";
import { listVideoCommentsPage } from "@/lib/queries";
import {
  DELETE as unlikeComment,
  POST as likeComment,
} from "@/app/api/comments/[id]/like/route";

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

function like(commentId: string, cookie?: string) {
  const headers = new Headers({ host: "localhost:4000" });
  if (cookie) headers.set("cookie", cookie);
  return likeComment(new Request(`${BASE}/api/comments/${commentId}/like`, { method: "POST", headers }), {
    params: Promise.resolve({ id: commentId }),
  });
}

function unlike(commentId: string, cookie?: string) {
  const headers = new Headers({ host: "localhost:4000" });
  if (cookie) headers.set("cookie", cookie);
  return unlikeComment(
    new Request(`${BASE}/api/comments/${commentId}/like`, { method: "DELETE", headers }),
    { params: Promise.resolve({ id: commentId }) },
  );
}

async function rowFor(videoId: string, viewerId: string | null, commentId: string) {
  const page = await listVideoCommentsPage({ videoId, viewerId, isOwner: false });
  return page.comments.find((row) => row.id === commentId);
}

// ---------- seed ----------
const OWNER_EMAIL = "verify-comment-likes-owner@example.com";
const VIEWER_EMAIL = "verify-comment-likes-viewer@example.com";
const SECOND_EMAIL = "verify-comment-likes-second@example.com";

await db.delete(users).where(eq(users.email, OWNER_EMAIL));
await db.delete(users).where(eq(users.email, VIEWER_EMAIL));
await db.delete(users).where(eq(users.email, SECOND_EMAIL));

const ownerSignUp = await signUp(OWNER_EMAIL, "VerifyCommentLikes123!", "Owner");
const viewerSignUp = await signUp(VIEWER_EMAIL, "VerifyCommentLikes123!", "Viewer");
const secondSignUp = await signUp(SECOND_EMAIL, "VerifyCommentLikes123!", "Second");
if (ownerSignUp.status !== 200 || viewerSignUp.status !== 200 || secondSignUp.status !== 200) {
  console.error("Could not create test sessions.");
  process.exit(1);
}

const owner = await db.query.user.findFirst({ where: eq(users.email, OWNER_EMAIL) });
const viewer = await db.query.user.findFirst({ where: eq(users.email, VIEWER_EMAIL) });
const second = await db.query.user.findFirst({ where: eq(users.email, SECOND_EMAIL) });
if (!owner || !viewer || !second) {
  console.error("Could not load test users.");
  process.exit(1);
}

const [channel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: "Comment Likes", handle: "verify-comment-likes" })
  .returning();

const [video] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Comment likes fixture",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
  })
  .returning();

const [comment] = await db
  .insert(comments)
  .values({
    videoId: video.id,
    authorId: viewer.id,
    body: "A likeable comment",
    status: "published",
  })
  .returning();

// ---------- baseline ----------
const before = await rowFor(video.id, null, comment.id);
check("new comment starts at zero likes", before?.likeCount === 0, before?.likeCount);
check("anonymous viewer has not liked", before?.viewerLiked === false, before?.viewerLiked);

// ---------- anonymous cannot like ----------
const anon = await like(comment.id);
check("anonymous like is rejected", anon.status === 401, anon.status);

// ---------- viewer likes ----------
const firstLike = await like(comment.id, viewerSignUp.cookie);
const firstBody = (await firstLike.json()) as { liked: boolean; likeCount: number };
check("like succeeds", firstLike.status === 200 && firstBody.liked === true, firstBody);
check("like count increments to 1", firstBody.likeCount === 1, firstBody.likeCount);

const viewerRow = await rowFor(video.id, viewer.id, comment.id);
check("viewer sees own like", viewerRow?.viewerLiked === true, viewerRow?.viewerLiked);
check("viewer sees count 1", viewerRow?.likeCount === 1, viewerRow?.likeCount);

const anonRow = await rowFor(video.id, null, comment.id);
check("anonymous sees count but not the like", anonRow?.likeCount === 1 && anonRow?.viewerLiked === false, anonRow);

// ---------- idempotent like ----------
const repeat = await like(comment.id, viewerSignUp.cookie);
const repeatBody = (await repeat.json()) as { likeCount: number };
check("liking twice does not double count", repeatBody.likeCount === 1, repeatBody.likeCount);

// ---------- second viewer ----------
const secondLike = await like(comment.id, secondSignUp.cookie);
const secondBody = (await secondLike.json()) as { likeCount: number };
check("second viewer increments to 2", secondBody.likeCount === 2, secondBody.likeCount);

// ---------- unlike ----------
const removed = await unlike(comment.id, viewerSignUp.cookie);
const removedBody = (await removed.json()) as { liked: boolean; likeCount: number };
check("unlike succeeds", removed.status === 200 && removedBody.liked === false, removedBody);
check("unlike decrements to 1", removedBody.likeCount === 1, removedBody.likeCount);

const afterUnlike = await rowFor(video.id, viewer.id, comment.id);
check("viewer no longer liked", afterUnlike?.viewerLiked === false, afterUnlike?.viewerLiked);

// ---------- removed comment cannot be liked ----------
await db
  .update(comments)
  .set({ status: "removed" })
  .where(eq(comments.id, comment.id));
const removedLike = await like(comment.id, secondSignUp.cookie);
check("removed comment cannot be liked", removedLike.status === 404, removedLike.status);

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));
await db.delete(users).where(eq(users.id, viewer.id));
await db.delete(users).where(eq(users.id, second.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

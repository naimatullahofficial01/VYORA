/**
 * Verification for "your comment got a like" notifications: creation,
 * idempotency, self-like suppression, preference gating and cleanup when the
 * last like is removed.
 *
 * Run with: bun run verify:comment-like-notify
 */
import { and, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import {
  channels,
  comments,
  notificationPreferences,
  notifications,
  videos,
} from "@/lib/db/schema/app-schema";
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
  return likeComment(
    new Request(`${BASE}/api/comments/${commentId}/like`, { method: "POST", headers }),
    { params: Promise.resolve({ id: commentId }) },
  );
}

function unlike(commentId: string, cookie?: string) {
  const headers = new Headers({ host: "localhost:4000" });
  if (cookie) headers.set("cookie", cookie);
  return unlikeComment(
    new Request(`${BASE}/api/comments/${commentId}/like`, { method: "DELETE", headers }),
    { params: Promise.resolve({ id: commentId }) },
  );
}

function commentLikeNotifications(userId: string) {
  return db
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, userId),
        eq(notifications.kind, "comment_like"),
      ),
    );
}

async function setCommentsPreference(userId: string, enabled: boolean) {
  await db
    .insert(notificationPreferences)
    .values({ userId, comments: enabled, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: notificationPreferences.userId,
      set: { comments: enabled, updatedAt: new Date() },
    });
}

// ---------- seed ----------
const AUTHOR_EMAIL = "verify-like-notify-author@example.com";
const LIKER_EMAIL = "verify-like-notify-liker@example.com";

await db.delete(users).where(eq(users.email, AUTHOR_EMAIL));
await db.delete(users).where(eq(users.email, LIKER_EMAIL));

const authorSignUp = await signUp(AUTHOR_EMAIL, "VerifyLikeNotify123!", "Author");
const likerSignUp = await signUp(LIKER_EMAIL, "VerifyLikeNotify123!", "Liker");
if (authorSignUp.status !== 200 || likerSignUp.status !== 200) {
  console.error("Could not create test sessions.");
  process.exit(1);
}

const author = await db.query.user.findFirst({ where: eq(users.email, AUTHOR_EMAIL) });
const liker = await db.query.user.findFirst({ where: eq(users.email, LIKER_EMAIL) });
if (!author || !liker) {
  console.error("Could not load test users.");
  process.exit(1);
}

const [channel] = await db
  .insert(channels)
  .values({ userId: author.id, name: "Like Notify", handle: "verify-like-notify" })
  .returning();

const [video] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Like notification fixture",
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
    authorId: author.id,
    body: "A comment worth a like",
    status: "published",
  })
  .returning();

// ---------- baseline ----------
check(
  "no like notification before any like",
  (await commentLikeNotifications(author.id)).length === 0,
);

// ---------- liker likes author's comment ----------
const first = await like(comment.id, likerSignUp.cookie);
check("like succeeds", first.status === 200, first.status);

const afterFirst = await commentLikeNotifications(author.id);
check("author receives one notification", afterFirst.length === 1, afterFirst.length);
const notif = afterFirst[0];
check("notification kind is comment_like", notif?.kind === "comment_like", notif?.kind);
check(
  "notification points at the comment",
  notif?.sourceCommentId === comment.id,
  notif?.sourceCommentId,
);
check(
  "notification links to the video",
  notif?.href === `/watch/${video.id}`,
  notif?.href,
);
check(
  "notification names the liker",
  notif?.title === `${liker.name} liked your comment`,
  notif?.title,
);
check("notification body carries the comment", notif?.body === comment.body, notif?.body);
check("notification starts unread", notif?.readAt === null, notif?.readAt);

// ---------- idempotent like ----------
await like(comment.id, likerSignUp.cookie);
check(
  "liking twice does not duplicate the notification",
  (await commentLikeNotifications(author.id)).length === 1,
);

// ---------- self-like never notifies ----------
await like(comment.id, authorSignUp.cookie);
check(
  "liking your own comment sends nothing",
  (await commentLikeNotifications(author.id)).length === 1,
);

// ---------- cleanup only when the last like goes ----------
await unlike(comment.id, likerSignUp.cookie);
check(
  "notification survives while another like remains",
  (await commentLikeNotifications(author.id)).length === 1,
);

await unlike(comment.id, authorSignUp.cookie);
check(
  "notification is removed when the last like is gone",
  (await commentLikeNotifications(author.id)).length === 0,
);

// ---------- preference gating ----------
await setCommentsPreference(author.id, false);
await like(comment.id, likerSignUp.cookie);
check(
  "disabled comments preference suppresses like notifications",
  (await commentLikeNotifications(author.id)).length === 0,
);

await unlike(comment.id, likerSignUp.cookie);
await setCommentsPreference(author.id, true);
await like(comment.id, likerSignUp.cookie);
check(
  "re-enabled preference restores like notifications",
  (await commentLikeNotifications(author.id)).length === 1,
);

// ---------- cleanup ----------
await db.delete(users).where(eq(users.id, author.id));
await db.delete(users).where(eq(users.id, liker.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
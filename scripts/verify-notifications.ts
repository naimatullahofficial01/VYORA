/**
 * Verification for notification preferences: defaults, persistence through the
 * API, and enforcement when comments, replies and new uploads are produced.
 *
 * Run with: bun run verify:notifications
 */
import { and, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import {
  channels,
  comments,
  notifications,
  subscriptions,
  videos,
} from "@/lib/db/schema/app-schema";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  canNotifyUser,
  filterNotifiableUserIds,
  getNotificationPreferences,
  saveNotificationPreferences,
} from "@/lib/notification-preferences";
import {
  GET as prefsGet,
  PATCH as prefsPatch,
} from "@/app/api/notifications/preferences/route";
import { POST as commentPost } from "@/app/api/videos/[id]/comments/route";
import { PATCH as videoPatch } from "@/app/api/videos/[id]/route";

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

async function countNotifications(userId: string) {
  const rows = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(eq(notifications.userId, userId));
  return rows.length;
}

// ---------- seed ----------
const OWNER_EMAIL = "verify-notify-owner@example.com";
const SUB_EMAIL = "verify-notify-sub@example.com";

await db.delete(users).where(eq(users.email, OWNER_EMAIL));
await db.delete(users).where(eq(users.email, SUB_EMAIL));

const ownerSignUp = await signUp(OWNER_EMAIL, "VerifyNotifyPass123!", "Owner");
const subSignUp = await signUp(SUB_EMAIL, "VerifyNotifyPass123!", "Subscriber");
if (ownerSignUp.status !== 200 || subSignUp.status !== 200) {
  console.error("Could not create test sessions.");
  process.exit(1);
}

const owner = await db.query.user.findFirst({ where: eq(users.email, OWNER_EMAIL) });
const subscriber = await db.query.user.findFirst({
  where: eq(users.email, SUB_EMAIL),
});
if (!owner || !subscriber) {
  console.error("Could not load test users.");
  process.exit(1);
}

const [channel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: "Notify", handle: "verify-notify" })
  .returning();

await db
  .insert(subscriptions)
  .values({ channelId: channel.id, subscriberId: subscriber.id });

const [video] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Notify fixture",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
  })
  .returning();

const [publishVideo] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Publish fixture",
    visibility: "private",
    status: "ready",
    provider: "local",
  })
  .returning();

// ---------- defaults ----------
const defaults = await getNotificationPreferences(owner.id);
check(
  "missing row falls back to everything enabled",
  defaults.newVideo && defaults.comments && defaults.replies,
  defaults,
);
check(
  "defaults constant is all true",
  Object.values(DEFAULT_NOTIFICATION_PREFERENCES).every(Boolean),
);

const saved = await saveNotificationPreferences(owner.id, {
  newVideo: true,
  comments: false,
  replies: false,
});
check("save persists disabled kinds", !saved.comments && !saved.replies, saved);

const reread = await getNotificationPreferences(owner.id);
check("disabled kinds survive a reload", !reread.comments && !reread.replies, reread);

const updated = await saveNotificationPreferences(owner.id, {
  ...reread,
  replies: true,
});
check("partial save keeps other kinds", !updated.comments && updated.replies, updated);

// ---------- api ----------
const anonGet = await prefsGet(request("/api/notifications/preferences"));
check("anonymous read is rejected", anonGet.status === 401, anonGet.status);
const anonPatch = await prefsPatch(
  request("/api/notifications/preferences", {
    method: "PATCH",
    body: { comments: true },
  }),
);
check("anonymous write is rejected", anonPatch.status === 401, anonPatch.status);

const getResponse = await prefsGet(
  request("/api/notifications/preferences", { cookie: subSignUp.cookie }),
);
const getBody = (await getResponse.json()) as {
  preferences: { newVideo: boolean; comments: boolean; replies: boolean };
};
check(
  "api returns defaults for a fresh account",
  getResponse.status === 200 &&
    getBody.preferences.newVideo &&
    getBody.preferences.comments &&
    getBody.preferences.replies,
  getBody,
);

const emptyPatch = await prefsPatch(
  request("/api/notifications/preferences", {
    method: "PATCH",
    cookie: subSignUp.cookie,
    body: {},
  }),
);
check("empty update is rejected", emptyPatch.status === 400, emptyPatch.status);

const wrongType = await prefsPatch(
  request("/api/notifications/preferences", {
    method: "PATCH",
    cookie: subSignUp.cookie,
    body: { comments: "no" },
  }),
);
check("non-boolean value is rejected", wrongType.status === 400, wrongType.status);

const patchResponse = await prefsPatch(
  request("/api/notifications/preferences", {
    method: "PATCH",
    cookie: subSignUp.cookie,
    body: { comments: false },
  }),
);
const patchBody = (await patchResponse.json()) as {
  preferences: { newVideo: boolean; comments: boolean; replies: boolean };
};
check(
  "api applies a partial update",
  patchResponse.status === 200 &&
    patchBody.preferences.comments === false &&
    patchBody.preferences.replies === true,
  patchBody,
);

const afterPatch = await getNotificationPreferences(subscriber.id);
check("api update is persisted", afterPatch.comments === false, afterPatch);

// ---------- filtering ----------
await saveNotificationPreferences(subscriber.id, {
  newVideo: true,
  comments: false,
  replies: true,
});
const allowedComments = await filterNotifiableUserIds(
  [subscriber.id],
  "comment",
);
check("comment filter respects the preference", allowedComments.length === 0, allowedComments);
const allowedReplies = await filterNotifiableUserIds(
  [subscriber.id],
  "reply",
);
check("reply filter stays enabled", allowedReplies.length === 1, allowedReplies);
check("single-user check mirrors the filter", !(await canNotifyUser(subscriber.id, "comment")));
check("single-user check allows replies", await canNotifyUser(subscriber.id, "reply"));

const unknown = await filterNotifiableUserIds(["user-with-no-prefs"], "new_video");
check("accounts without a row are treated as opted in", unknown.length === 1, unknown);
const emptyFilter = await filterNotifiableUserIds([], "comment");
check("empty recipient list short-circuits", emptyFilter.length === 0, emptyFilter);

// ---------- comment notifications ----------
const commentPath = `/api/videos/${video.id}/comments`;
async function commentAsSubscriber(body: string) {
  return commentPost(
    request(commentPath, {
      method: "POST",
      cookie: subSignUp.cookie,
      body: { body },
    }),
    { params: Promise.resolve({ id: video.id }) },
  );
}

const beforeComments = await countNotifications(owner.id);
const mutedComment = await commentAsSubscriber("Comment while muted");
check("comment still posts when notifications are off", mutedComment.status === 200, mutedComment.status);
check(
  "owner is not notified while comments are disabled",
  (await countNotifications(owner.id)) === beforeComments,
  await countNotifications(owner.id),
);

await saveNotificationPreferences(owner.id, {
  newVideo: true,
  comments: true,
  replies: true,
});
const enabledComment = await commentAsSubscriber("Comment while enabled");
check("comment posts when notifications are on", enabledComment.status === 200, enabledComment.status);
check(
  "owner is notified once comments are enabled",
  (await countNotifications(owner.id)) === beforeComments + 1,
  await countNotifications(owner.id),
);

// reply notifications
const [parentComment] = await db
  .insert(comments)
  .values({
    videoId: video.id,
    authorId: owner.id,
    body: "Parent comment",
    status: "published",
  })
  .returning();

const beforeReplies = await countNotifications(owner.id);
const replyResponse = await commentPost(
  request(commentPath, {
    method: "POST",
    cookie: subSignUp.cookie,
    body: { body: "A reply", parentId: parentComment.id },
  }),
  { params: Promise.resolve({ id: video.id }) },
);
check("reply posts", replyResponse.status === 200, replyResponse.status);
check(
  "reply notifies the parent author",
  (await countNotifications(owner.id)) === beforeReplies + 1,
  await countNotifications(owner.id),
);

// ---------- new video notifications ----------
async function publishAsOwner() {
  return videoPatch(
    request(`/api/videos/${publishVideo.id}`, {
      method: "PATCH",
      cookie: ownerSignUp.cookie,
      body: { visibility: "public" },
    }),
    { params: Promise.resolve({ id: publishVideo.id }) },
  );
}

const beforePublish = await countNotifications(subscriber.id);
const publish = await publishAsOwner();
check("video publishes", publish.status === 200, publish.status);
check(
  "subscriber gets a new-video notification",
  (await countNotifications(subscriber.id)) === beforePublish + 1,
  await countNotifications(subscriber.id),
);

await saveNotificationPreferences(subscriber.id, {
  newVideo: false,
  comments: true,
  replies: true,
});
await db
  .update(videos)
  .set({ visibility: "private" })
  .where(eq(videos.id, publishVideo.id));
const beforeMutedPublish = await countNotifications(subscriber.id);
const mutedPublish = await publishAsOwner();
check("video re-publishes", mutedPublish.status === 200, mutedPublish.status);
check(
  "subscriber who muted uploads is skipped",
  (await countNotifications(subscriber.id)) === beforeMutedPublish,
  await countNotifications(subscriber.id),
);

const mutedRows = await db
  .select({ id: notifications.id })
  .from(notifications)
  .where(
    and(
      eq(notifications.userId, subscriber.id),
      eq(notifications.kind, "new_video"),
    ),
  );
check("only the earlier upload notification exists", mutedRows.length === 1, mutedRows.length);

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));
await db.delete(users).where(eq(users.id, subscriber.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

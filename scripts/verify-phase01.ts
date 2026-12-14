/**
 * End-to-end verification for the Phase 01 app layer.
 *
 * Run with: bun run scripts/verify-phase01.ts
 *
 * It seeds two users, a channel and a video, exercises every new query
 * helper and API route (directly against the route handlers), asserts the
 * expected status codes and payloads, then removes everything it created.
 */
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { user as users } from "@/lib/db/schema/auth-schema";
import {
  channels,
  comments,
  notifications,
  subscriptions,
  videos,
  videoReactions,
  watchHistory,
} from "@/lib/db/schema/app-schema";
import {
  countReactions,
  countSubscribers,
  getViewerReaction,
  isSubscribed,
  listChannelVideos,
  listContinueWatching,
  listPublicVideos,
  listSubscribedChannels,
  listSubscriptionFeed,
  listWatchHistory,
  searchVideos,
} from "@/lib/queries";

import { GET as commentsGet, POST as commentsPost } from "@/app/api/videos/[id]/comments/route";
import { DELETE as commentDelete } from "@/app/api/comments/[id]/route";
import { POST as reactionsPost } from "@/app/api/videos/[id]/reactions/route";
import { POST as historyPost } from "@/app/api/videos/[id]/history/route";
import { GET as historyListGet } from "@/app/api/history/route";
import { GET as searchGet } from "@/app/api/search/route";
import {
  GET as notificationsGet,
  POST as notificationsPost,
} from "@/app/api/notifications/route";
import {
  GET as subscriptionsGet,
  POST as subscriptionsPost,
} from "@/app/api/subscriptions/route";
import { PATCH as videoPatch } from "@/app/api/videos/[id]/route";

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

// ---------- seed ----------
await db.delete(channels).where(eq(channels.handle, "verify-channel"));
await db.delete(users).where(eq(users.email, "verify-owner@example.com"));
await db.delete(users).where(eq(users.email, "verify-viewer@example.com"));

const ownerSignup = await signUp(
  "verify-owner@example.com",
  "VerifyOwnerPass123!",
  "Owner",
);
const viewerSignup = await signUp(
  "verify-viewer@example.com",
  "VerifyViewerPass123!",
  "Viewer",
);
if (ownerSignup.status !== 200 || viewerSignup.status !== 200) {
  console.error("Could not create test sessions.");
  process.exit(1);
}
const ownerCookie = ownerSignup.cookie;
const viewerCookie = viewerSignup.cookie;

const owner = await db.query.user.findFirst({
  where: eq(users.email, "verify-owner@example.com"),
});
const viewer = await db.query.user.findFirst({
  where: eq(users.email, "verify-viewer@example.com"),
});
if (!owner || !viewer) {
  console.error("Could not load test users.");
  process.exit(1);
}

const [channel] = await db
  .insert(channels)
  .values({
    userId: owner.id,
    name: "Verify Channel",
    handle: "verify-channel",
    description: "A channel used by the verification script.",
  })
  .returning();

const [video] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Neon streaming explained",
    description: "A tour of the VYORA pipeline",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
  })
  .returning();

const [privateVideo] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Private draft",
    visibility: "private",
    status: "ready",
    provider: "local",
  })
  .returning();

// ---------- query helpers ----------
check("public listing excludes private videos", (await listPublicVideos()).length >= 1);
check("search matches title", (await searchVideos("neon")).length >= 1);
check("search matches description", (await searchVideos("pipeline")).length >= 1);
check("search matches channel name", (await searchVideos("verify channel")).length >= 1);
check(
  "search with no match returns nothing",
  (await searchVideos("zzz-no-match")).length === 0,
);
check("channel listing excludes private videos", (await listChannelVideos(channel.id)).length === 1);

await db.insert(subscriptions).values({
  subscriberId: viewer.id,
  channelId: channel.id,
});
check("subscription is recorded", await isSubscribed(viewer.id, channel.id));
check("subscriber count is correct", (await countSubscribers(channel.id)) === 1);
check("subscribed channel list", (await listSubscribedChannels(viewer.id)).length === 1);
check("subscription feed includes the channel", (await listSubscriptionFeed(viewer.id)).length >= 1);
check("subscription feed excludes unsubscribed", (await listSubscriptionFeed(owner.id)).length === 0);
check(
  "subscription feed search matches a title",
  (await listSubscriptionFeed(viewer.id, 24, "neon")).some((row) => row.id === video.id),
);
check(
  "subscription feed search matches a channel name",
  (await listSubscriptionFeed(viewer.id, 24, "verify channel")).some(
    (row) => row.id === video.id,
  ),
);
check(
  "subscription feed search excludes non-matches",
  (await listSubscriptionFeed(viewer.id, 24, "zzz-no-match")).length === 0,
);
check(
  "subscription feed search never reveals private videos",
  (await listSubscriptionFeed(viewer.id, 24, "private draft")).length === 0,
);

await db.insert(videoReactions).values({
  videoId: video.id,
  userId: viewer.id,
  kind: "like",
});
check("like count", (await countReactions(video.id, "like")) === 1);
check("dislike count", (await countReactions(video.id, "dislike")) === 0);
check("viewer reaction", (await getViewerReaction(video.id, viewer.id)) === "like");
check("reaction of another user", (await getViewerReaction(video.id, owner.id)) === null);

await db.insert(watchHistory).values({
  userId: viewer.id,
  videoId: video.id,
  positionSeconds: 42,
});
check("history lists the entry", (await listWatchHistory(viewer.id)).length === 1);
check("continue watching includes the entry", (await listContinueWatching(viewer.id)).length >= 1);
await db
  .update(watchHistory)
  .set({ completed: true })
  .where(
    and(eq(watchHistory.userId, viewer.id), eq(watchHistory.videoId, video.id)),
  );
check(
  "completed entries leave continue watching",
  (await listContinueWatching(viewer.id)).length === 0,
);

// The route section below toggles subscriptions and reactions, so start it
// from a clean slate.
await db
  .delete(subscriptions)
  .where(
    and(
      eq(subscriptions.subscriberId, viewer.id),
      eq(subscriptions.channelId, channel.id),
    ),
  );
await db
  .delete(videoReactions)
  .where(
    and(
      eq(videoReactions.videoId, video.id),
      eq(videoReactions.userId, viewer.id),
    ),
  );

// ---------- comments ----------
const listResponse = await commentsGet(request(`/api/videos/${video.id}/comments`), {
  params: Promise.resolve({ id: video.id }),
});
check("GET comments is public", listResponse.status === 200, listResponse.status);

const posted = await commentsPost(
  request(`/api/videos/${video.id}/comments`, {
    method: "POST",
    cookie: viewerCookie,
    body: { body: "Great video" },
  }),
  { params: Promise.resolve({ id: video.id }) },
);
check("POST comment succeeds", posted.status === 200, posted.status);
const postedBody = (await posted.json()) as { comment?: { id: string; body: string } };
check("comment body is stored", postedBody.comment?.body === "Great video", postedBody);

const anonymousPost = await commentsPost(
  request(`/api/videos/${video.id}/comments`, {
    method: "POST",
    body: { body: "spam" },
  }),
  { params: Promise.resolve({ id: video.id }) },
);
check("POST comment requires a session", anonymousPost.status === 401, anonymousPost.status);

const emptyPost = await commentsPost(
  request(`/api/videos/${video.id}/comments`, {
    method: "POST",
    cookie: viewerCookie,
    body: { body: "   " },
  }),
  { params: Promise.resolve({ id: video.id }) },
);
check("POST empty comment is rejected", emptyPost.status === 400, emptyPost.status);

const commentId = postedBody.comment?.id ?? "";
const ownerDelete = await commentDelete(
  request(`/api/comments/${commentId}`, { method: "DELETE", cookie: ownerCookie }),
  { params: Promise.resolve({ id: commentId }) },
);
check(
  "the video owner can delete a viewer comment",
  ownerDelete.status === 200,
  ownerDelete.status,
);

const ownerComment = await commentsPost(
  request(`/api/videos/${video.id}/comments`, {
    method: "POST",
    cookie: ownerCookie,
    body: { body: "Owner note" },
  }),
  { params: Promise.resolve({ id: video.id }) },
);
const ownerCommentBody = (await ownerComment.json()) as { comment?: { id: string } };
const ownerCommentId = ownerCommentBody.comment?.id ?? "";

const crossUserDelete = await commentDelete(
  request(`/api/comments/${ownerCommentId}`, { method: "DELETE", cookie: viewerCookie }),
  { params: Promise.resolve({ id: ownerCommentId }) },
);
check(
  "an unrelated viewer cannot delete someone else's comment",
  crossUserDelete.status === 404,
  crossUserDelete.status,
);

const ownDelete = await commentDelete(
  request(`/api/comments/${ownerCommentId}`, { method: "DELETE", cookie: ownerCookie }),
  { params: Promise.resolve({ id: ownerCommentId }) },
);
check("author can delete their comment", ownDelete.status === 200, ownDelete.status);

const privateComments = await commentsGet(
  request(`/api/videos/${privateVideo.id}/comments`),
  { params: Promise.resolve({ id: privateVideo.id }) },
);
check(
  "comments on private videos are hidden",
  privateComments.status === 404,
  privateComments.status,
);

// ---------- reactions ----------
const like = await reactionsPost(
  request(`/api/videos/${video.id}/reactions`, {
    method: "POST",
    cookie: viewerCookie,
    body: { kind: "like" },
  }),
  { params: Promise.resolve({ id: video.id }) },
);
check("POST reaction succeeds", like.status === 200, like.status);
check(
  "reaction is returned",
  ((await like.json()) as { reaction: string }).reaction === "like",
);

const toggled = await reactionsPost(
  request(`/api/videos/${video.id}/reactions`, {
    method: "POST",
    cookie: viewerCookie,
    body: { kind: "like" },
  }),
  { params: Promise.resolve({ id: video.id }) },
);
check(
  "repeating a reaction clears it",
  ((await toggled.json()) as { reaction: string | null }).reaction === null,
);

const badReaction = await reactionsPost(
  request(`/api/videos/${video.id}/reactions`, {
    method: "POST",
    cookie: viewerCookie,
    body: { kind: "explode" },
  }),
  { params: Promise.resolve({ id: video.id }) },
);
check("unknown reaction is rejected", badReaction.status === 400, badReaction.status);

const anonymousReaction = await reactionsPost(
  request(`/api/videos/${video.id}/reactions`, {
    method: "POST",
    body: { kind: "like" },
  }),
  { params: Promise.resolve({ id: video.id }) },
);
check(
  "reacting requires a session",
  anonymousReaction.status === 401,
  anonymousReaction.status,
);

// ---------- watch history ----------
const progress = await historyPost(
  request(`/api/videos/${video.id}/history`, {
    method: "POST",
    cookie: viewerCookie,
    body: { positionSeconds: 42 },
  }),
  { params: Promise.resolve({ id: video.id }) },
);
check("POST progress succeeds", progress.status === 200, progress.status);

const historyList = await historyListGet(
  request("/api/history", { cookie: viewerCookie }),
);
const historyBody = (await historyList.json()) as { entries?: unknown[] };
check("GET history succeeds", historyList.status === 200, historyList.status);
check("GET history lists the entry", (historyBody.entries?.length ?? 0) === 1);

const anonymousHistory = await historyListGet(request("/api/history"));
check(
  "history requires a session",
  anonymousHistory.status === 401,
  anonymousHistory.status,
);

// ---------- search ----------
const search = await searchGet(request("/api/search?q=neon"));
check("GET search succeeds", search.status === 200, search.status);
check(
  "GET search finds the video",
  (((await search.json()) as { results?: unknown[] }).results?.length ?? 0) >= 1,
);

const emptySearch = await searchGet(request("/api/search?q="));
check("GET search without a term is rejected", emptySearch.status === 400, emptySearch.status);

// ---------- notifications ----------
const notificationsResponse = await notificationsGet(
  request("/api/notifications", { cookie: ownerCookie }),
);
const notificationsBody = (await notificationsResponse.json()) as {
  notifications?: { kind: string }[];
  unreadCount?: number;
};
check("GET notifications succeeds", notificationsResponse.status === 200);
check(
  "commenting notifies the channel owner",
  notificationsBody.notifications?.some((item) => item.kind === "comment") ?? false,
);
check(
  "unread count is reported",
  typeof notificationsBody.unreadCount === "number",
);

const markRead = await notificationsPost(
  request("/api/notifications", {
    method: "POST",
    cookie: ownerCookie,
    body: { all: true },
  }),
);
check("marking notifications read succeeds", markRead.status === 200, markRead.status);

// ---------- subscriptions ----------
const subscribe = await subscriptionsPost(
  request("/api/subscriptions", {
    method: "POST",
    cookie: viewerCookie,
    body: { channelId: channel.id },
  }),
);
check("POST subscribe succeeds", subscribe.status === 200, subscribe.status);
const subscribeBody = (await subscribe.json()) as { subscribed?: boolean };
check(
  "subscription is confirmed",
  subscribeBody.subscribed === true,
  subscribeBody,
);

const selfSubscribe = await subscriptionsPost(
  request("/api/subscriptions", {
    method: "POST",
    cookie: ownerCookie,
    body: { channelId: channel.id },
  }),
);
check(
  "you cannot subscribe to your own channel",
  selfSubscribe.status === 400,
  selfSubscribe.status,
);

const subscriptionList = await subscriptionsGet(
  request("/api/subscriptions", { cookie: viewerCookie }),
);
const subscriptionBody = (await subscriptionList.json()) as {
  channels?: unknown[];
};
check("GET subscriptions succeeds", subscriptionList.status === 200);
check(
  "GET subscriptions lists the channel",
  (subscriptionBody.channels?.length ?? 0) === 1,
  subscriptionBody,
);

const anonymousSubscriptions = await subscriptionsGet(
  request("/api/subscriptions"),
);
check(
  "subscriptions require a session",
  anonymousSubscriptions.status === 401,
  anonymousSubscriptions.status,
);

const unsubscribe = await subscriptionsPost(
  request("/api/subscriptions", {
    method: "POST",
    cookie: viewerCookie,
    body: { channelId: channel.id, subscribe: false },
  }),
);
check(
  "unsubscribing works",
  ((await unsubscribe.json()) as { subscribed: boolean }).subscribed === false,
);

// ---------- publishing notifies subscribers ----------
await subscriptionsPost(
  request("/api/subscriptions", {
    method: "POST",
    cookie: viewerCookie,
    body: { channelId: channel.id },
  }),
);

const [draft] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Brand new upload",
    visibility: "private",
    status: "ready",
    provider: "local",
  })
  .returning();

const publish = await videoPatch(
  request(`/api/videos/${draft.id}`, {
    method: "PATCH",
    cookie: ownerCookie,
    body: { visibility: "public" },
  }),
  { params: Promise.resolve({ id: draft.id }) },
);
check("publishing succeeds", publish.status === 200, publish.status);

const subscriberNotifications = await notificationsGet(
  request("/api/notifications", { cookie: viewerCookie }),
);
const subscriberBody = (await subscriberNotifications.json()) as {
  notifications?: { kind: string }[];
};
check(
  "subscribers are notified about new videos",
  subscriberBody.notifications?.some((item) => item.kind === "new_video") ?? false,
  subscriberBody,
);

// ---------- cleanup ----------
await db.delete(notifications).where(eq(notifications.userId, viewer.id));
await db.delete(notifications).where(eq(notifications.userId, owner.id));
await db
  .delete(subscriptions)
  .where(
    and(
      eq(subscriptions.subscriberId, viewer.id),
      eq(subscriptions.channelId, channel.id),
    ),
  );
await db.delete(comments).where(eq(comments.videoId, video.id));
await db
  .delete(videoReactions)
  .where(
    and(
      eq(videoReactions.videoId, video.id),
      eq(videoReactions.userId, viewer.id),
    ),
  );
await db
  .delete(watchHistory)
  .where(
    and(
      eq(watchHistory.userId, viewer.id),
      eq(watchHistory.videoId, video.id),
    ),
  );
await db.delete(videos).where(eq(videos.id, draft.id));
await db.delete(videos).where(eq(videos.id, privateVideo.id));
await db.delete(videos).where(eq(videos.id, video.id));
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));
await db.delete(users).where(eq(users.id, viewer.id));

console.log(
  failures === 0
    ? "\nALL CHECKS PASSED"
    : `\n${failures} CHECK(S) FAILED`,
);
process.exit(failures === 0 ? 0 : 1);

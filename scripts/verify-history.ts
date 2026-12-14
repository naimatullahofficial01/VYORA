/**
 * Verification for watch-history management: removing a single entry, clearing
 * all history, per-user isolation, unknown-entry handling and auth guards.
 *
 * Run with: bun run verify:history
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, videos, watchHistory } from "@/lib/db/schema/app-schema";
import {
  clearWatchHistory,
  listWatchHistory,
  removeWatchHistoryEntry,
} from "@/lib/queries";
import { DELETE as clearHistoryDelete } from "@/app/api/history/route";
import { DELETE as removeEntryDelete } from "@/app/api/history/[videoId]/route";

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

function removeEntry(videoId: string, cookie?: string) {
  const headers = new Headers({ host: "localhost:4000" });
  if (cookie) headers.set("cookie", cookie);
  return removeEntryDelete(
    new Request(`${BASE}/api/history/${videoId}`, { method: "DELETE", headers }),
    { params: Promise.resolve({ videoId }) },
  );
}

function clearAll(cookie?: string) {
  const headers = new Headers({ host: "localhost:4000" });
  if (cookie) headers.set("cookie", cookie);
  return clearHistoryDelete(
    new Request(`${BASE}/api/history`, { method: "DELETE", headers }),
  );
}

// ---------- seed ----------
const OWNER_EMAIL = "verify-history-owner@example.com";
const OTHER_EMAIL = "verify-history-other@example.com";

for (const email of [OWNER_EMAIL, OTHER_EMAIL]) {
  await db.delete(users).where(eq(users.email, email));
}

const ownerSignUp = await signUp(OWNER_EMAIL, "VerifyHistoryPass123!", "Owner");
const otherSignUp = await signUp(OTHER_EMAIL, "VerifyHistoryPass123!", "Other");
if (ownerSignUp.status !== 200 || otherSignUp.status !== 200) {
  console.error("Could not create test sessions.");
  process.exit(1);
}

const owner = await db.query.user.findFirst({ where: eq(users.email, OWNER_EMAIL) });
const other = await db.query.user.findFirst({ where: eq(users.email, OTHER_EMAIL) });
if (!owner || !other) {
  console.error("Could not load test users.");
  process.exit(1);
}

const token = `zqx${Date.now().toString(36)}`;

const [channel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: `History ${token}`, handle: `history-${token}` })
  .returning();

const videoRows = await db
  .insert(videos)
  .values(
    ["First", "Second", "Third"].map((label) => ({
      channelId: channel.id,
      title: `${label} ${token}`,
      status: "ready" as const,
      visibility: "public" as const,
      publishedAt: new Date(),
    })),
  )
  .returning();

const [v1, v2, v3] = videoRows;

const seedHistory = async () => {
  await db.delete(watchHistory).where(eq(watchHistory.userId, owner.id));
  await db.delete(watchHistory).where(eq(watchHistory.userId, other.id));
  await db.insert(watchHistory).values([
    { userId: owner.id, videoId: v1.id, positionSeconds: 10, watchedAt: new Date(Date.now() - 3000) },
    { userId: owner.id, videoId: v2.id, positionSeconds: 20, watchedAt: new Date(Date.now() - 2000) },
    { userId: owner.id, videoId: v3.id, positionSeconds: 30, watchedAt: new Date(Date.now() - 1000) },
    { userId: other.id, videoId: v1.id, positionSeconds: 5, watchedAt: new Date() },
  ]);
};

await seedHistory();

// ---------- query helpers ----------
const ownerIds = async () => (await listWatchHistory(owner.id)).map((entry) => entry.id);

// ---------- search ----------
const searchedSecond = await listWatchHistory(owner.id, 60, `Second ${token}`);
check(
  "history search matches a title",
  searchedSecond.map((entry) => entry.id).join(",") === v2.id,
  searchedSecond.map((entry) => entry.id),
);
const searchedChannel = await listWatchHistory(owner.id, 60, token);
check(
  "history search matches the channel name token",
  searchedChannel.length === 3,
  searchedChannel.length,
);
const searchedNone = await listWatchHistory(owner.id, 60, "no-such-history-token");
check("history search excludes non-matches", searchedNone.length === 0, searchedNone.length);
const searchedBlank = await listWatchHistory(owner.id, 60, "   ");
check("blank history search returns everything", searchedBlank.length === 3, searchedBlank.length);

check("history starts with three entries", (await ownerIds()).length === 3, await ownerIds());
check(
  "history is ordered by recency",
  (await ownerIds()).join(",") === [v3.id, v2.id, v1.id].join(","),
  await ownerIds(),
);

const removed = await removeWatchHistoryEntry(owner.id, v2.id);
check("removing an entry reports success", removed === true, removed);
check(
  "removing an entry drops only that video",
  (await ownerIds()).join(",") === [v3.id, v1.id].join(","),
  await ownerIds(),
);

const removedAgain = await removeWatchHistoryEntry(owner.id, v2.id);
check("removing a missing entry reports false", removedAgain === false, removedAgain);

await seedHistory();
const clearedCount = await clearWatchHistory(owner.id);
check("clearing removes every entry", clearedCount === 3, clearedCount);
check("owner history is empty after clearing", (await ownerIds()).length === 0, await ownerIds());
check(
  "clearing is scoped to one user",
  (await listWatchHistory(other.id)).length === 1,
  await listWatchHistory(other.id),
);

// ---------- API guards ----------
await seedHistory();

const anonymousRemove = await removeEntry(v1.id);
check("anonymous remove is rejected", anonymousRemove.status === 401, anonymousRemove.status);
const anonymousClear = await clearAll();
check("anonymous clear is rejected", anonymousClear.status === 401, anonymousClear.status);

const removeResponse = await removeEntry(v2.id, ownerSignUp.cookie);
check("authenticated remove returns 200", removeResponse.status === 200, removeResponse.status);
check(
  "authenticated remove drops the entry",
  (await ownerIds()).join(",") === [v3.id, v1.id].join(","),
  await ownerIds(),
);

const missingResponse = await removeEntry(v2.id, ownerSignUp.cookie);
check("removing a missing entry returns 404", missingResponse.status === 404, missingResponse.status);

const otherIsolated = await listWatchHistory(other.id);
check(
  "one user's remove does not affect another",
  otherIsolated.length === 1 && otherIsolated[0].id === v1.id,
  otherIsolated.map((entry) => entry.id),
);

const clearResponse = await clearAll(ownerSignUp.cookie);
const clearBody = (await clearResponse.json()) as { removed?: number };
check("authenticated clear returns 200", clearResponse.status === 200, clearResponse.status);
check("clear response reports the removed count", clearBody.removed === 2, clearBody);
check("owner history is empty after API clear", (await ownerIds()).length === 0, await ownerIds());

const clearEmpty = await clearAll(ownerSignUp.cookie);
const clearEmptyBody = (await clearEmpty.json()) as { removed?: number };
check("clearing an empty history is idempotent", clearEmpty.status === 200 && clearEmptyBody.removed === 0, clearEmptyBody);

// ---------- cleanup ----------
await db.delete(watchHistory).where(eq(watchHistory.userId, owner.id));
await db.delete(watchHistory).where(eq(watchHistory.userId, other.id));
await db.delete(channels).where(eq(channels.id, channel.id));
for (const user of [owner, other]) {
  await db.delete(users).where(eq(users.id, user.id));
}

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

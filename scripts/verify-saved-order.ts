/**
 * Verification for Watch later ordering: newest saves land at the top and the
 * up/down reorder endpoints move items deterministically.
 *
 * Run with: bun run verify:saved-order
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, videos } from "@/lib/db/schema/app-schema";
import { listSavedVideos, nextSavedPosition } from "@/lib/queries";
import { GET as savedGet, POST as savedPost } from "@/app/api/saved/route";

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

const OWNER_EMAIL = "verify-saved-order-owner@example.com";
await db.delete(users).where(eq(users.email, OWNER_EMAIL));

const signUpResult = await signUp(OWNER_EMAIL, "VerifySavedOrder123!", "Owner");
if (signUpResult.status !== 200) {
  console.error("Could not create test session.");
  process.exit(1);
}
const owner = await db.query.user.findFirst({ where: eq(users.email, OWNER_EMAIL) });
if (!owner) {
  console.error("Could not load test user.");
  process.exit(1);
}

const [channel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: "Saved Order", handle: "verify-saved-order" })
  .returning();

const videoIds: string[] = [];
for (const title of ["First", "Second", "Third"]) {
  const [row] = await db
    .insert(videos)
    .values({
      channelId: channel.id,
      title: `Saved ${title}`,
      visibility: "public",
      status: "ready",
      provider: "local",
      publishedAt: new Date(),
    })
    .returning({ id: videos.id });
  videoIds.push(row.id);
}

const [first, second, third] = videoIds;

check("empty list position starts at 0", (await nextSavedPosition(owner.id)) === 0);

for (const videoId of [first, second, third]) {
  const response = await savedPost(
    request("/api/saved", {
      method: "POST",
      cookie: signUpResult.cookie,
      body: { videoId, save: true },
    }),
  );
  check(`save ${videoId.slice(0, 6)} succeeds`, response.status === 200, response.status);
}

const order = (await listSavedVideos(owner.id)).map((row) => row.id);
check(
  "newest saved appears first",
  order[0] === third && order[1] === second && order[2] === first,
  order,
);

const searchSecond = await listSavedVideos(owner.id, "Second");
check(
  "saved search matches a title",
  searchSecond.length === 1 && searchSecond[0]?.id === second,
  searchSecond.map((row) => row.id),
);
const searchChannel = await listSavedVideos(owner.id, "Saved Order");
check("saved search matches the channel name", searchChannel.length === 3, searchChannel.length);
const searchNone = await listSavedVideos(owner.id, "no-such-saved-token");
check("saved search excludes non-matches", searchNone.length === 0, searchNone.length);

async function reorder(videoId: string, direction: "up" | "down") {
  const response = await savedPost(
    request("/api/saved", {
      method: "POST",
      cookie: signUpResult.cookie,
      body: { videoId, direction },
    }),
  );
  return response;
}

const moveUp = await reorder(first, "up");
check("reorder up succeeds", moveUp.status === 200, moveUp.status);
const afterUp = (await listSavedVideos(owner.id)).map((row) => row.id);
check(
  "moving the last item up swaps it with its neighbour",
  afterUp[0] === third && afterUp[1] === first && afterUp[2] === second,
  afterUp,
);

const moveDown = await reorder(third, "down");
check("reorder down succeeds", moveDown.status === 200, moveDown.status);
const afterDown = (await listSavedVideos(owner.id)).map((row) => row.id);
check(
  "moving the top item down swaps it with its neighbour",
  afterDown[0] === first && afterDown[1] === third && afterDown[2] === second,
  afterDown,
);

const topUp = await reorder(first, "up");
const topUpBody = (await topUp.json()) as { moved?: boolean };
check("moving the first item up is a no-op", topUpBody.moved === false, topUpBody);

const bottomDown = await reorder(second, "down");
const bottomDownBody = (await bottomDown.json()) as { moved?: boolean };
check("moving the last item down is a no-op", bottomDownBody.moved === false, bottomDownBody);

const missing = await reorder("00000000-0000-0000-0000-000000000000", "up");
check("reordering an unsaved video is a 404", missing.status === 404, missing.status);

const get = await savedGet(request("/api/saved", { cookie: signUpResult.cookie }));
const getBody = (await get.json()) as { videos: { id: string }[] };
check(
  "GET saved reflects the reordered list",
  getBody.videos.map((row) => row.id).join() === afterDown.join(),
  getBody.videos.map((row) => row.id),
);

await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

/**
 * Verification for moving a playlist video straight to the top or bottom.
 *
 * Run with: bun run verify:playlist-edge
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, playlists, videos } from "@/lib/db/schema/app-schema";
import { listPlaylistVideos, movePlaylistVideo } from "@/lib/queries";
import { PATCH as patchPlaylist } from "@/app/api/playlists/[id]/route";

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

function patch(playlistId: string, body: unknown, cookie?: string) {
  const headers = new Headers({
    host: "localhost:4000",
    "content-type": "application/json",
  });
  if (cookie) headers.set("cookie", cookie);
  return patchPlaylist(
    new Request(`${BASE}/api/playlists/${playlistId}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: playlistId }) },
  );
}

const OWNER_EMAIL = "verify-playlist-edge-owner@example.com";
await db.delete(users).where(eq(users.email, OWNER_EMAIL));

const ownerSignUp = await signUp(OWNER_EMAIL, "VerifyPlaylistEdge123!", "Owner");
if (ownerSignUp.status !== 200) {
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
  .values({ userId: owner.id, name: "Edge Playlist", handle: "verify-playlist-edge" })
  .returning();

const titles = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"];
const created = [];
for (const title of titles) {
  const [video] = await db
    .insert(videos)
    .values({
      channelId: channel.id,
      title: `Edge ${title}`,
      visibility: "public",
      status: "ready",
      provider: "local",
      publishedAt: new Date(),
    })
    .returning();
  created.push(video);
}

const [playlist] = await db
  .insert(playlists)
  .values({ channelId: channel.id, title: "Edge order", visibility: "private" })
  .returning();

for (const video of created) {
  await patch(playlist.id, { addVideoId: video.id }, ownerSignUp.cookie);
}

async function order() {
  const items = await listPlaylistVideos(playlist.id);
  return items.map((item) => item.title.replace("Edge ", ""));
}

check(
  "videos are appended in insertion order",
  JSON.stringify(await order()) === JSON.stringify(titles),
  await order(),
);

// ---------- bottom -> top ----------
const result = await patch(
  playlist.id,
  { moveToEdgeVideoId: created[4].id, edge: "top" },
  ownerSignUp.cookie,
);
check("edge move succeeds", result.status === 200, result.status);
check(
  "moving the last video to the top reorders the list",
  JSON.stringify(await order()) ===
    JSON.stringify(["Echo", "Alpha", "Bravo", "Charlie", "Delta"]),
  await order(),
);

// ---------- top -> bottom ----------
await patch(
  playlist.id,
  { moveToEdgeVideoId: created[0].id, edge: "bottom" },
  ownerSignUp.cookie,
);
check(
  "moving the first video to the bottom reorders the list",
  JSON.stringify(await order()) ===
    JSON.stringify(["Echo", "Bravo", "Charlie", "Delta", "Alpha"]),
  await order(),
);

// ---------- middle -> top ----------
await patch(
  playlist.id,
  { moveToEdgeVideoId: created[2].id, edge: "top" },
  ownerSignUp.cookie,
);
check(
  "a middle video can jump to the top",
  JSON.stringify(await order()) ===
    JSON.stringify(["Charlie", "Echo", "Bravo", "Delta", "Alpha"]),
  await order(),
);

// ---------- idempotent ----------
await patch(
  playlist.id,
  { moveToEdgeVideoId: created[2].id, edge: "top" },
  ownerSignUp.cookie,
);
check(
  "moving the top video to the top is a no-op",
  JSON.stringify(await order()) ===
    JSON.stringify(["Charlie", "Echo", "Bravo", "Delta", "Alpha"]),
  await order(),
);

// ---------- positions stay compact ----------
const items = await listPlaylistVideos(playlist.id);
check(
  "positions are rewritten without gaps",
  JSON.stringify(items.map((item) => item.position)) === JSON.stringify([0, 1, 2, 3, 4]),
  items.map((item) => item.position),
);

// ---------- unknown video ----------
const missing = await patch(
  playlist.id,
  { moveToEdgeVideoId: "does-not-exist", edge: "top" },
  ownerSignUp.cookie,
);
check("unknown video is rejected", missing.status === 404, missing.status);

// ---------- auth ----------
const anon = await patch(playlist.id, { moveToEdgeVideoId: created[0].id, edge: "top" });
check("anonymous edge move is rejected", anon.status === 401, anon.status);

// ---------- direct helper ----------
const direct = await movePlaylistVideo(playlist.id, created[3].id, "top");
check("helper reports a move", direct.moved === true, direct);
check(
  "helper move lands at the top",
  (await order())[0] === "Delta",
  await order(),
);

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
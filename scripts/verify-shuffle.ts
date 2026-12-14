/**
 * Verification for deterministic playlist shuffling: stable order per seed,
 * full permutation, and a start video kept first.
 *
 * Run with: bun run verify:shuffle
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import {
  channels,
  playlistVideos,
  playlists,
  videos,
} from "@/lib/db/schema/app-schema";
import { seededShuffle, shuffleFrom } from "@/lib/playlist-shuffle";
import { getPlaylistContext } from "@/lib/queries";

const BASE = "http://localhost:4000";

let failures = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (!condition) failures += 1;
  console.log(
    `${condition ? "PASS" : "FAIL"} ${label}${condition ? "" : ` -> ${JSON.stringify(detail)}`}`,
  );
}

const items = Array.from({ length: 20 }, (_, index) => ({ id: `v${index}` }));

const a = seededShuffle(items, "playlist-123");
const b = seededShuffle(items, "playlist-123");
const c = seededShuffle(items, "playlist-999");

check("same seed is deterministic", a.map((i) => i.id).join() === b.map((i) => i.id).join(), "");
check("different seeds differ", a.map((i) => i.id).join() !== c.map((i) => i.id).join(), "");
check("shuffle is a permutation", new Set(a.map((i) => i.id)).size === items.length, a.length);
check("original array is untouched", items[0].id === "v0", items[0].id);
check("empty list stays empty", seededShuffle([], "seed").length === 0, "");

const withStart = shuffleFrom(items, "playlist-123", "v7");
check("start video is first", withStart[0]?.id === "v7", withStart[0]?.id);
check("start shuffle is still a permutation", new Set(withStart.map((i) => i.id)).size === items.length, withStart.length);
check(
  "start shuffle is stable",
  shuffleFrom(items, "playlist-123", "v7").map((i) => i.id).join() === withStart.map((i) => i.id).join(),
  "",
);
const unknownStart = shuffleFrom(items, "playlist-123", "missing");
check("unknown start falls back to plain shuffle", unknownStart.map((i) => i.id).join() === a.map((i) => i.id).join(), "");

// ---------- DB-backed playlist context ----------
const OWNER_EMAIL = "verify-shuffle-owner@example.com";
await db.delete(users).where(eq(users.email, OWNER_EMAIL));

const signUp = await auth.handler(
  new Request(`${BASE}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", host: "localhost:4000" },
    body: JSON.stringify({ email: OWNER_EMAIL, password: "VerifyShufflePass123!", name: "Owner" }),
  }),
);
if (signUp.status !== 200) {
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
  .values({ userId: owner.id, name: "Shuffle", handle: "verify-shuffle" })
  .returning();
const [playlist] = await db
  .insert(playlists)
  .values({ channelId: channel.id, title: "Shuffle mix", visibility: "public" })
  .returning();

const videoIds: string[] = [];
for (let index = 0; index < 6; index += 1) {
  const [row] = await db
    .insert(videos)
    .values({
      channelId: channel.id,
      title: `Shuffle ${index}`,
      visibility: "public",
      status: "ready",
      provider: "local",
      publishedAt: new Date(Date.now() - index * 1000),
    })
    .returning({ id: videos.id });
  videoIds.push(row.id);
  await db
    .insert(playlistVideos)
    .values({ playlistId: playlist.id, videoId: row.id, position: index });
}

const plain = await getPlaylistContext(playlist.id, videoIds[3]);
const shuffled = await getPlaylistContext(playlist.id, videoIds[3], { shuffle: true });

check("non-shuffled context keeps position order", plain?.next?.id === videoIds[4], plain?.next?.id);
check("shuffled context reuses the same items", shuffled?.items.length === plain?.items.length, shuffled?.items.length);
check(
  "shuffled context finds the video",
  shuffled?.items[shuffled.index]?.id === videoIds[3],
  shuffled?.index,
);

await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

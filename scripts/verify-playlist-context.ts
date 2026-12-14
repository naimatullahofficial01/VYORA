/**
 * Verification for watch-page playlist context: position and prev/next
 * neighbours inside a playlist, membership checks, public playlist discovery
 * ("appears in"), and visibility scoping.
 *
 * Run with: bun run verify:playlist-context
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
import {
  getPlaylistContext,
  listChannelPlaylists,
  listPlaylistVideos,
  listPublicPlaylistsContaining,
} from "@/lib/queries";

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
  return response.status;
}

// ---------- seed ----------
const OWNER_EMAIL = "verify-playlistctx-owner@example.com";
const OTHER_EMAIL = "verify-playlistctx-other@example.com";

for (const email of [OWNER_EMAIL, OTHER_EMAIL]) {
  await db.delete(users).where(eq(users.email, email));
}

if (
  (await signUp(OWNER_EMAIL, "VerifyPlaylistCtxPass123!", "Owner")) !== 200 ||
  (await signUp(OTHER_EMAIL, "VerifyPlaylistCtxPass123!", "Other")) !== 200
) {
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
  .values({ userId: owner.id, name: `Playlist ${token}`, handle: `plctx-${token}` })
  .returning();

const [otherChannel] = await db
  .insert(channels)
  .values({ userId: other.id, name: `Other ${token}`, handle: `plctx-other-${token}` })
  .returning();

const videoRows = await db
  .insert(videos)
  .values(
    ["One", "Two", "Three"].map((label, index) => ({
      channelId: channel.id,
      title: `${label} ${token}`,
      status: "ready" as const,
      visibility: "public" as const,
      publishedAt: new Date(),
      durationSeconds: (index + 1) * 100,
    })),
  )
  .returning();

const [v1, v2, v3] = videoRows;

const [foreignVideo] = await db
  .insert(videos)
  .values({
    channelId: otherChannel.id,
    title: `Foreign ${token}`,
    status: "ready",
    visibility: "public",
    publishedAt: new Date(),
  })
  .returning();

const [publicPlaylist] = await db
  .insert(playlists)
  .values({
    channelId: channel.id,
    title: `Public ${token}`,
    visibility: "public",
  })
  .returning();

const [privatePlaylist] = await db
  .insert(playlists)
  .values({
    channelId: channel.id,
    title: `Private ${token}`,
    visibility: "private",
  })
  .returning();

await db.insert(playlistVideos).values([
  { playlistId: publicPlaylist.id, videoId: v1.id, position: 0 },
  { playlistId: publicPlaylist.id, videoId: v2.id, position: 1 },
  { playlistId: publicPlaylist.id, videoId: v3.id, position: 2 },
  { playlistId: privatePlaylist.id, videoId: v2.id, position: 0 },
]);

// ---------- context ----------
const first = await getPlaylistContext(publicPlaylist.id, v1.id);
check("context resolves for a member video", Boolean(first), first === null);
check("context reports the position", first?.index === 0, first?.index);
check("context counts every item", first?.items.length === 3, first?.items.length);
check("first item has no previous", first?.previous === null, first?.previous?.id);
check("first item links to the second", first?.next?.id === v2.id, first?.next?.id);

const middle = await getPlaylistContext(publicPlaylist.id, v2.id);
check("middle item reports index 1", middle?.index === 1, middle?.index);
check("middle item previous is the first", middle?.previous?.id === v1.id, middle?.previous?.id);
check("middle item next is the third", middle?.next?.id === v3.id, middle?.next?.id);

const last = await getPlaylistContext(publicPlaylist.id, v3.id);
check("last item reports the final index", last?.index === 2, last?.index);
check("last item has no next", last?.next === null, last?.next?.id);
check("last item previous is the second", last?.previous?.id === v2.id, last?.previous?.id);

check("context carries the playlist row", first?.playlist.id === publicPlaylist.id, first?.playlist.id);

const notMember = await getPlaylistContext(publicPlaylist.id, foreignVideo.id);
check("context returns null for a non-member video", notMember === null, notMember);

const missing = await getPlaylistContext("00000000-0000-0000-0000-000000000000", v1.id);
check("context returns null for an unknown playlist", missing === null, missing);

const privateContext = await getPlaylistContext(privatePlaylist.id, v2.id);
check("context still resolves for a private playlist", Boolean(privateContext), privateContext === null);
check("private playlist context reports its visibility", privateContext?.playlist.visibility === "private", privateContext?.playlist.visibility);

// ---------- appears in ----------
const appears = await listPublicPlaylistsContaining(v2.id);
check("public discovery finds the playlist", appears.some((p) => p.id === publicPlaylist.id), appears.map((p) => p.title));
check("public discovery excludes private playlists", !appears.some((p) => p.id === privatePlaylist.id), appears.map((p) => p.title));
check(
  "public discovery reports the video count",
  appears.find((p) => p.id === publicPlaylist.id)?.videoCount === 3,
  appears.map((p) => `${p.title}:${p.videoCount}`),
);
check(
  "public discovery includes the channel",
  appears.find((p) => p.id === publicPlaylist.id)?.channelHandle === channel.handle,
  appears.map((p) => p.channelHandle),
);

const appearsV1 = await listPublicPlaylistsContaining(v1.id);
check("discovery is scoped to the video", appearsV1.length === 1 && appearsV1[0].id === publicPlaylist.id, appearsV1.map((p) => p.title));

const appearsForeign = await listPublicPlaylistsContaining(foreignVideo.id);
check("discovery returns nothing for an unsaved video", appearsForeign.length === 0, appearsForeign);

const limited = await listPublicPlaylistsContaining(v2.id, 1);
check("discovery honours the limit", limited.length === 1, limited.length);

// ---------- channel playlist totals ----------
const channelPlaylists = await listChannelPlaylists(channel.id);
const publicRow = channelPlaylists.find((p) => p.id === publicPlaylist.id);
check("channel listing includes the playlist", Boolean(publicRow), channelPlaylists.map((p) => p.title));
check("channel listing sums the video durations", publicRow?.totalDurationSeconds === 600, publicRow?.totalDurationSeconds);

const searchedPlaylists = await listChannelPlaylists(channel.id, undefined, "Public");
check(
  "playlist search matches a title",
  searchedPlaylists.length === 1 && searchedPlaylists[0]?.id === publicPlaylist.id,
  searchedPlaylists.map((p) => p.title),
);
const searchedPlaylistsNone = await listChannelPlaylists(
  channel.id,
  undefined,
  "no-such-playlist-token",
);
check(
  "playlist search excludes non-matches",
  searchedPlaylistsNone.length === 0,
  searchedPlaylistsNone.length,
);
const searchedPlaylistsPrivate = await listChannelPlaylists(channel.id, undefined, "Private");
check(
  "playlist search still respects the channel scope",
  searchedPlaylistsPrivate.length === 1 &&
    searchedPlaylistsPrivate[0]?.id === privatePlaylist.id,
  searchedPlaylistsPrivate.map((p) => p.title),
);

const playlistItems = await listPlaylistVideos(publicPlaylist.id);
check("playlist items expose durations", playlistItems.every((item) => typeof item.durationSeconds === "number"), playlistItems.map((item) => item.durationSeconds));
check(
  "playlist item durations add up",
  playlistItems.reduce((sum, item) => sum + (item.durationSeconds ?? 0), 0) === 600,
  playlistItems.map((item) => item.durationSeconds),
);

// ---------- cleanup ----------
for (const c of [channel, otherChannel]) {
  await db.delete(channels).where(eq(channels.id, c.id));
}
for (const user of [owner, other]) {
  await db.delete(users).where(eq(users.id, user.id));
}

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

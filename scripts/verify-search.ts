/**
 * Verification for unified search: channel and playlist matching, ordering,
 * visibility rules, and the search API payload.
 *
 * Run with: bun run verify:search
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import {
  channels,
  playlistVideos,
  playlists,
  subscriptions,
  videos,
} from "@/lib/db/schema/app-schema";
import {
  searchChannels,
  searchPlaylists,
  searchVideos,
} from "@/lib/queries";
import { GET as searchGet } from "@/app/api/search/route";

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
const OWNER_EMAIL = "verify-search-owner@example.com";
const FAN_EMAIL = "verify-search-fan@example.com";
const OTHER_EMAIL = "verify-search-other@example.com";

for (const email of [OWNER_EMAIL, FAN_EMAIL, OTHER_EMAIL]) {
  await db.delete(users).where(eq(users.email, email));
}

if (
  (await signUp(OWNER_EMAIL, "VerifySearchPass123!", "Owner")) !== 200 ||
  (await signUp(FAN_EMAIL, "VerifySearchPass123!", "Fan")) !== 200 ||
  (await signUp(OTHER_EMAIL, "VerifySearchPass123!", "Other")) !== 200
) {
  console.error("Could not create test sessions.");
  process.exit(1);
}

const owner = await db.query.user.findFirst({ where: eq(users.email, OWNER_EMAIL) });
const fan = await db.query.user.findFirst({ where: eq(users.email, FAN_EMAIL) });
const other = await db.query.user.findFirst({ where: eq(users.email, OTHER_EMAIL) });
if (!owner || !fan || !other) {
  console.error("Could not load test users.");
  process.exit(1);
}

const token = `zqx${Date.now().toString(36)}`;
const bigHandle = `search-big-${token}`;
const smallHandle = `search-small-${token}`;

const [bigChannel] = await db
  .insert(channels)
  .values({
    userId: owner.id,
    name: `Big ${token} Studio`,
    handle: bigHandle,
    description: `Channel about ${token} documentaries`,
  })
  .returning();

const [smallChannel] = await db
  .insert(channels)
  .values({
    userId: other.id,
    name: `Small ${token}`,
    handle: smallHandle,
    description: "Unrelated description",
  })
  .returning();

const fanHandle = `search-fan-${Date.now().toString(36)}`;
await db
  .insert(channels)
  .values({
    userId: fan.id,
    name: "Totally different",
    handle: fanHandle,
  })
  .returning();

await db.insert(subscriptions).values([
  { channelId: bigChannel.id, subscriberId: fan.id },
  { channelId: bigChannel.id, subscriberId: other.id },
]);

const [video] = await db
  .insert(videos)
  .values({
    channelId: bigChannel.id,
    title: `${token} episode`,
    category: "music",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
  })
  .returning();

const [otherCategoryVideo] = await db
  .insert(videos)
  .values({
    channelId: bigChannel.id,
    title: `${token} tutorial`,
    category: "technology",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
  })
  .returning();

const [publicPlaylist] = await db
  .insert(playlists)
  .values({
    channelId: bigChannel.id,
    title: `${token} collection`,
    description: "Curated list",
    visibility: "public",
  })
  .returning();

const [privatePlaylist] = await db
  .insert(playlists)
  .values({
    channelId: bigChannel.id,
    title: `${token} private list`,
    visibility: "private",
  })
  .returning();

await db.insert(playlistVideos).values([
  { playlistId: publicPlaylist.id, videoId: video.id, position: 0 },
]);

// ---------- channel search ----------
const channelHits = await searchChannels(token, 10);
check("channel search matches names", channelHits.some((c) => c.id === bigChannel.id), channelHits.map((c) => c.name));
check("channel search matches descriptions", channelHits.some((c) => c.id === smallChannel.id), channelHits.map((c) => c.name));
check("unrelated channels are excluded", !channelHits.some((c) => c.name === "Totally different"), channelHits.map((c) => c.name));
check(
  "channel search orders by subscriber count",
  channelHits[0]?.id === bigChannel.id,
  channelHits.map((c) => `${c.name}:${c.subscribers}`),
);
check("channel hits report subscribers", channelHits[0]?.subscribers === 2, channelHits[0]?.subscribers);

const byHandle = await searchChannels(bigHandle, 10);
check("channel search matches handles", byHandle.some((c) => c.id === bigChannel.id), byHandle.map((c) => c.handle));

const limited = await searchChannels(token, 1);
check("channel search honours the limit", limited.length === 1, limited.length);

const noChannels = await searchChannels(`nomatch-${token}`, 10);
check("channel search returns nothing for a miss", noChannels.length === 0, noChannels.length);

// ---------- playlist search ----------
const playlistHits = await searchPlaylists(token, 10);
check("playlist search matches titles", playlistHits.some((p) => p.id === publicPlaylist.id), playlistHits.map((p) => p.title));
check("playlist search excludes private playlists", !playlistHits.some((p) => p.id === privatePlaylist.id), playlistHits.map((p) => p.title));
check("playlist hits include the channel name", playlistHits[0]?.channelName === bigChannel.name, playlistHits[0]?.channelName);
check("playlist hits count videos", playlistHits[0]?.videos === 1, playlistHits[0]?.videos);

const playlistByDescription = await searchPlaylists("Curated list", 10);
check(
  "playlist search matches descriptions",
  playlistByDescription.some((p) => p.id === publicPlaylist.id),
  playlistByDescription.map((p) => p.title),
);

const noPlaylists = await searchPlaylists(`nomatch-${token}`, 10);
check("playlist search returns nothing for a miss", noPlaylists.length === 0, noPlaylists.length);

// ---------- api ----------
const apiResponse = await searchGet(
  new Request(`${BASE}/api/search?q=${encodeURIComponent(token)}`, {
    headers: { host: "localhost:4000" },
  }),
);
const apiBody = (await apiResponse.json()) as {
  results?: { id: string }[];
  channels?: { id: string; subscribers: number }[];
  playlists?: { id: string }[];
};
check("search API returns 200", apiResponse.status === 200, apiResponse.status);
check("search API includes videos", Boolean(apiBody.results?.some((r) => r.id === video.id)), apiBody.results);
check("search API includes channels", Boolean(apiBody.channels?.some((c) => c.id === bigChannel.id)), apiBody.channels);
check("search API includes playlists", Boolean(apiBody.playlists?.some((p) => p.id === publicPlaylist.id)), apiBody.playlists);
check(
  "search API omits private playlists",
  !apiBody.playlists?.some((p) => p.id === privatePlaylist.id),
  apiBody.playlists,
);

const emptyQuery = await searchGet(
  new Request(`${BASE}/api/search?q=`, { headers: { host: "localhost:4000" } }),
);
check("search API rejects an empty query", emptyQuery.status === 400, emptyQuery.status);

// ---------- category filter ----------
const allHits = await searchVideos(token, { limit: 20 });
check(
  "search finds both videos before filtering",
  allHits.some((v) => v.id === video.id) &&
    allHits.some((v) => v.id === otherCategoryVideo.id),
  allHits.map((v) => v.id),
);
const musicHits = await searchVideos(token, { category: "music", limit: 20 });
check(
  "category filter keeps the matching video",
  musicHits.some((v) => v.id === video.id),
  musicHits.map((v) => v.id),
);
check(
  "category filter excludes other categories",
  !musicHits.some((v) => v.id === otherCategoryVideo.id),
  musicHits.map((v) => v.id),
);
check(
  "category filter scopes every row to the category",
  musicHits.every((v) => v.category === "music"),
  musicHits.map((v) => v.category),
);

// ---------- cleanup ----------
for (const channel of [bigChannel, smallChannel]) {
  await db.delete(channels).where(eq(channels.id, channel.id));
}
await db.delete(channels).where(eq(channels.handle, fanHandle));
for (const user of [owner, fan, other]) {
  await db.delete(users).where(eq(users.id, user.id));
}

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

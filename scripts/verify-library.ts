/**
 * Verification for creator library filtering: status filters (including the
 * processing/uploading grouping), title/description search, all four sort
 * orders, graceful fallback for unknown params, and channel isolation.
 *
 * Run with: bun run verify:library
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, videoViews, videos } from "@/lib/db/schema/app-schema";
import {
  listChannelLibraryVideos,
  type LibrarySort,
  type LibraryStatus,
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
const OWNER_EMAIL = "verify-library-owner@example.com";
const OTHER_EMAIL = "verify-library-other@example.com";

for (const email of [OWNER_EMAIL, OTHER_EMAIL]) {
  await db.delete(users).where(eq(users.email, email));
}

if (
  (await signUp(OWNER_EMAIL, "VerifyLibraryPass123!", "Owner")) !== 200 ||
  (await signUp(OTHER_EMAIL, "VerifyLibraryPass123!", "Other")) !== 200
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
  .values({ userId: owner.id, name: `Library ${token}`, handle: `library-${token}` })
  .returning();

const [otherChannel] = await db
  .insert(channels)
  .values({ userId: other.id, name: `Other ${token}`, handle: `other-library-${token}` })
  .returning();

const base = Date.now() - 60_000;
const at = (minutesAgo: number) => new Date(base - minutesAgo * 60_000);

const inserted = await db
  .insert(videos)
  .values([
    {
      channelId: channel.id,
      title: `Alpha ${token} intro`,
      description: "An opening piece",
      status: "ready",
      visibility: "public",
      createdAt: at(10),
    },
    {
      channelId: channel.id,
      title: `Bravo ${token} followup`,
      description: "Mentions a hidden keyword zeta here",
      status: "processing",
      visibility: "private",
      createdAt: at(20),
    },
    {
      channelId: channel.id,
      title: `Charlie ${token} wrap`,
      description: "Closing notes",
      status: "uploading",
      visibility: "private",
      createdAt: at(30),
    },
    {
      channelId: channel.id,
      title: `Delta ${token} error`,
      description: "Broken encode",
      status: "failed",
      visibility: "private",
      createdAt: at(40),
    },
    {
      channelId: otherChannel.id,
      title: `Foreign ${token} clip`,
      description: "Belongs to another channel",
      status: "ready",
      visibility: "public",
      createdAt: at(5),
    },
  ])
  .returning();

const byTitle = (title: string) => inserted.find((v) => v.title.includes(title))!;
const alpha = byTitle("Alpha");
const bravo = byTitle("Bravo");
const charlie = byTitle("Charlie");
const delta = byTitle("Delta");
const foreign = byTitle("Foreign");

await db.insert(videoViews).values([
  { videoId: delta.id, viewerKey: `lib-a-${token}` },
  { videoId: delta.id, viewerKey: `lib-b-${token}` },
  { videoId: delta.id, viewerKey: `lib-c-${token}` },
  { videoId: alpha.id, viewerKey: `lib-d-${token}` },
  { videoId: bravo.id, viewerKey: `lib-e-${token}` },
  { videoId: bravo.id, viewerKey: `lib-f-${token}` },
]);

const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
const contains = (rows: { id: string }[], video: { id: string }) => rows.some((r) => r.id === video.id);

// ---------- defaults ----------
const all = await listChannelLibraryVideos(channel.id);
check("default listing returns every channel video", all.length === 4, all.length);
check("default listing excludes other channels", !contains(all, foreign), ids(all));
check(
  "default listing is newest first",
  ids(all).join(",") === [alpha.id, bravo.id, charlie.id, delta.id].join(","),
  ids(all),
);

// ---------- status ----------
const ready = await listChannelLibraryVideos(channel.id, { status: "ready" });
check("ready filter keeps only ready videos", ready.length === 1 && ready[0].id === alpha.id, ids(ready));

const failed = await listChannelLibraryVideos(channel.id, { status: "failed" });
check("failed filter keeps only failed videos", failed.length === 1 && failed[0].id === delta.id, ids(failed));

const processing = await listChannelLibraryVideos(channel.id, { status: "processing" });
check(
  "processing filter groups processing and uploading",
  processing.length === 2 &&
    contains(processing, bravo) &&
    contains(processing, charlie) &&
    !contains(processing, alpha),
  ids(processing),
);

// ---------- search ----------
const titleMatch = await listChannelLibraryVideos(channel.id, { query: "Bravo" });
check("query matches titles", titleMatch.length === 1 && titleMatch[0].id === bravo.id, ids(titleMatch));

const descriptionMatch = await listChannelLibraryVideos(channel.id, { query: "zeta" });
check(
  "query matches descriptions",
  descriptionMatch.length === 1 && descriptionMatch[0].id === bravo.id,
  ids(descriptionMatch),
);

const caseInsensitive = await listChannelLibraryVideos(channel.id, { query: "alpha" });
check("query is case insensitive", caseInsensitive.length === 1 && caseInsensitive[0].id === alpha.id, ids(caseInsensitive));

const miss = await listChannelLibraryVideos(channel.id, { query: `nomatch-${token}` });
check("query with no match returns nothing", miss.length === 0, ids(miss));

const combined = await listChannelLibraryVideos(channel.id, { query: token, status: "ready" });
check(
  "search and status filters combine",
  combined.length === 1 && combined[0].id === alpha.id,
  ids(combined),
);

// ---------- sorts ----------
const oldest = await listChannelLibraryVideos(channel.id, { sort: "oldest" });
check(
  "oldest sort orders ascending by creation",
  ids(oldest).join(",") === [delta.id, charlie.id, bravo.id, alpha.id].join(","),
  ids(oldest),
);

const alphabetical = await listChannelLibraryVideos(channel.id, { sort: "title" });
check(
  "title sort orders A to Z",
  ids(alphabetical).join(",") === [alpha.id, bravo.id, charlie.id, delta.id].join(","),
  ids(alphabetical),
);

const mostViewed = await listChannelLibraryVideos(channel.id, { sort: "views" });
check("views sort puts the most viewed first", mostViewed[0]?.id === delta.id, ids(mostViewed));
check(
  "views sort orders by count then recency",
  ids(mostViewed).join(",") === [delta.id, bravo.id, alpha.id, charlie.id].join(","),
  ids(mostViewed),
);

// ---------- fallbacks ----------
const unknownStatus = await listChannelLibraryVideos(channel.id, {
  status: "bogus" as unknown as LibraryStatus,
});
check("unknown status falls back to all", unknownStatus.length === 4, ids(unknownStatus));

const unknownSort = await listChannelLibraryVideos(channel.id, {
  sort: "bogus" as unknown as LibrarySort,
});
check(
  "unknown sort falls back to newest",
  ids(unknownSort).join(",") === [alpha.id, bravo.id, charlie.id, delta.id].join(","),
  ids(unknownSort),
);

// ---------- isolation ----------
const otherRows = await listChannelLibraryVideos(otherChannel.id, { query: token });
check(
  "listing is scoped to a single channel",
  otherRows.length === 1 && otherRows[0].id === foreign.id,
  ids(otherRows),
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

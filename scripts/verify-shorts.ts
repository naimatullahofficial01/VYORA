/**
 * End-to-end verification for Phase 04 Shorts: video format and the shorts feed.
 *
 * Run with: bun run verify:shorts
 */
import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, videos } from "@/lib/db/schema/app-schema";
import {
  countPublicVideos,
  listPublicVideos,
  listShorts,
} from "@/lib/queries";

const BASE = "http://localhost:4000";

let failures = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (!condition) failures += 1;
  console.log(
    `${condition ? "PASS" : "SI_SECRET_PASSWORD_SH07T9KM"} ${label}${condition ? "" : ` -> ${JSON.stringify(detail)}`}`,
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
await db.delete(channels).where(eq(channels.handle, "verify-shorts-channel"));
await db.delete(users).where(eq(users.email, "verify-shorts@example.com"));

const status = await signUp("verify-shorts@example.com", "VerifyShortsPass123!", "Shorts");
if (status !== 200) {
  console.error("Could not create test session.");
  process.exit(1);
}

const owner = await db.query.user.findFirst({
  where: eq(users.email, "verify-shorts@example.com"),
});
if (!owner) {
  console.error("Could not load test user.");
  process.exit(1);
}

const [channel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: "Verify Shorts", handle: "verify-shorts-channel" })
  .returning();

const seeded = await db
  .insert(videos)
  .values([
    {
      channelId: channel.id,
      title: "A vertical short",
      visibility: "public",
      status: "ready",
      provider: "local",
      format: "short",
      category: "entertainment",
      publishedAt: new Date(),
    },
    {
      channelId: channel.id,
      title: "A long-form video",
      visibility: "public",
      status: "ready",
      provider: "local",
      format: "long",
      category: "entertainment",
      publishedAt: new Date(),
    },
    {
      channelId: channel.id,
      title: "A private short",
      visibility: "private",
      status: "ready",
      provider: "local",
      format: "short",
    },
  ])
  .returning();

const shortVideo = seeded[0];
const longVideo = seeded[1];

// ---------- shorts feed ----------
const shorts = await listShorts(30);
check(
  "listShorts includes the public short",
  shorts.some((row) => row.id === shortVideo.id),
  shorts.map((row) => row.id),
);
check(
  "listShorts excludes long-form videos",
  !shorts.some((row) => row.id === longVideo.id),
  shorts.map((row) => row.id),
);
check(
  "listShorts excludes private shorts",
  !shorts.some((row) => row.title === "A private short"),
  shorts.map((row) => row.title),
);
check(
  "shorts rows carry playbackUrl",
  shorts.every((row) => "playbackUrl" in row),
  Object.keys(shorts[0] ?? {}),
);

// ---------- format filtering ----------
const longFeed = await listPublicVideos(24, 0, { format: "long" });
check(
  "the long feed excludes shorts",
  !longFeed.some((row) => row.id === shortVideo.id),
  longFeed.map((row) => row.id),
);
check(
  "the long feed includes long videos",
  longFeed.some((row) => row.id === longVideo.id),
  longFeed.map((row) => row.id),
);

const longCount = await countPublicVideos({ format: "long" });
const shortCount = await countPublicVideos({ format: "short" });
check("counts split by format", longCount >= 1 && shortCount >= 1, { longCount, shortCount });

// ---------- cleanup ----------
await db.delete(videos).where(inArray(videos.id, seeded.map((row) => row.id)));
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));

console.log(
  failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`,
);
process.exit(failures === 0 ? 0 : 1);
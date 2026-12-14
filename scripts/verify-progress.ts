/**
 * Verification for resume-progress badges: listViewerProgress returns a resume
 * percentage only for started-but-unfinished videos belonging to the viewer.
 *
 * Run with: bun run verify:progress
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, videos, watchHistory } from "@/lib/db/schema/app-schema";
import { listViewerProgress } from "@/lib/queries";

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

const OWNER_EMAIL = "verify-progress-owner@example.com";
const OTHER_EMAIL = "verify-progress-other@example.com";

await db.delete(users).where(eq(users.email, OWNER_EMAIL));
await db.delete(users).where(eq(users.email, OTHER_EMAIL));

if (
  (await signUp(OWNER_EMAIL, "VerifyProgress123!", "Owner")) !== 200 ||
  (await signUp(OTHER_EMAIL, "VerifyProgress123!", "Other")) !== 200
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

const [channel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: "Progress", handle: "verify-progress" })
  .returning();

async function makeVideo(title: string, durationSeconds: number) {
  const [row] = await db
    .insert(videos)
    .values({
      channelId: channel.id,
      title,
      visibility: "public",
      status: "ready",
      provider: "local",
      durationSeconds,
      publishedAt: new Date(),
    })
    .returning({ id: videos.id });
  return row.id;
}

const halfway = await makeVideo("Halfway", 100);
const finished = await makeVideo("Finished", 100);
const almostDone = await makeVideo("Almost done", 100);
const untouched = await makeVideo("Untouched", 100);
const otherUsersVideo = await makeVideo("Other viewer", 100);

await db.insert(watchHistory).values([
  { userId: owner.id, videoId: halfway, positionSeconds: 50, completed: false },
  { userId: owner.id, videoId: finished, positionSeconds: 100, completed: true },
  { userId: owner.id, videoId: almostDone, positionSeconds: 96, completed: false },
  { userId: owner.id, videoId: untouched, positionSeconds: 0, completed: false },
  { userId: other.id, videoId: otherUsersVideo, positionSeconds: 40, completed: false },
]);

const ids = [halfway, finished, almostDone, untouched, otherUsersVideo];
const progress = await listViewerProgress(owner.id, ids);

check("halfway video shows 50%", progress.get(halfway) === 50, progress.get(halfway));
check("completed video is omitted", !progress.has(finished), progress.get(finished));
check("near-complete video is omitted", !progress.has(almostDone), progress.get(almostDone));
check("unstarted video is omitted", !progress.has(untouched), progress.get(untouched));
check(
  "another viewer's history is not included",
  !progress.has(otherUsersVideo),
  progress.get(otherUsersVideo),
);

const empty = await listViewerProgress(owner.id, []);
check("empty input returns empty map", empty.size === 0, empty.size);

await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));
await db.delete(users).where(eq(users.id, other.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

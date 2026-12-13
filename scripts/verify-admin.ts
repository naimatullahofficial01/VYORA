/**
 * Verification for the platform admin surface: the ADMIN_EMAILS allow-list and
 * the platform-wide overview / channel / video / flagged-comment queries.
 *
 * Run with: bun run verify:admin
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, comments, videos } from "@/lib/db/schema/app-schema";
import {
  countFlaggedComments,
  getPlatformOverview,
  isPlatformAdmin,
  listAdminChannels,
  listRecentPlatformVideos,
} from "@/lib/platform";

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

// ---------- allow-list logic (no database) ----------
const originalAdminEmails = process.env.ADMIN_EMAILS;
process.env.ADMIN_EMAILS = "Owner@Example.com, second@example.com";

check("matches configured admin (case-insensitive)", isPlatformAdmin("owner@example.com"), null);
check("matches second admin", isPlatformAdmin("SECOND@example.com"), null);
check("rejects unlisted email", !isPlatformAdmin("someone@example.com"), null);
check("rejects empty email", !isPlatformAdmin(""), null);
check("rejects null email", !isPlatformAdmin(null), null);

process.env.ADMIN_EMAILS = "";
check("no admins when the list is empty", !isPlatformAdmin("owner@example.com"), null);

process.env.ADMIN_EMAILS = originalAdminEmails;

// ---------- database ----------
const EMAIL = "verify-admin@example.com";
await db.delete(users).where(eq(users.email, EMAIL));

if ((await signUp(EMAIL, "VerifyAdminPass123!", "Admin Tester")) !== 200) {
  console.error("Could not create test user.");
  process.exit(1);
}
const owner = await db.query.user.findFirst({ where: eq(users.email, EMAIL) });
if (!owner) {
  console.error("Could not load test user.");
  process.exit(1);
}

const token = `zqx${Date.now().toString(36)}`;
const [channel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: `Admin ${token}`, handle: `admin-${token}` })
  .returning();

const [readyVideo, processingVideo] = await db
  .insert(videos)
  .values([
    {
      channelId: channel.id,
      title: `Admin ready ${token}`,
      status: "ready",
      visibility: "public",
      publishedAt: new Date(),
    },
    {
      channelId: channel.id,
      title: `Admin processing ${token}`,
      status: "processing",
      visibility: "private",
    },
  ])
  .returning();

const [flaggedComment] = await db
  .insert(comments)
  .values({
    videoId: readyVideo.id,
    authorId: owner.id,
    body: `Flagged ${token}`,
    status: "published",
    reportedCount: 3,
  })
  .returning();

const overview = await getPlatformOverview();
check("overview counts at least one user", overview.users >= 1, overview.users);
check("overview counts at least one channel", overview.channels >= 1, overview.channels);
check("overview counts videos", overview.videos >= 2, overview.videos);
check("overview separates processing videos", overview.processingVideos >= 1, overview.processingVideos);
check("overview counts public ready videos", overview.publicVideos >= 1, overview.publicVideos);

const adminChannels = await listAdminChannels(100);
const channelRow = adminChannels.find((row) => row.id === channel.id);
check("admin channel listing includes the channel", Boolean(channelRow), adminChannels.length);
check("admin channel listing carries the owner email", channelRow?.ownerEmail === EMAIL, channelRow?.ownerEmail);
check("admin channel listing counts videos", channelRow?.videoCount === 2, channelRow?.videoCount);

const recent = await listRecentPlatformVideos(50);
check(
  "recent uploads include the seeded video",
  recent.some((row) => row.id === readyVideo.id),
  recent.map((row) => row.id).slice(0, 5),
);
check(
  "recent uploads expose status and visibility",
  recent.find((row) => row.id === processingVideo.id)?.status === "processing",
  recent.find((row) => row.id === processingVideo.id),
);

const flagged = await countFlaggedComments();
check("flagged comment count includes the reported comment", flagged >= 1, flagged);

// ---------- cleanup ----------
await db.delete(comments).where(eq(comments.id, flaggedComment.id));
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

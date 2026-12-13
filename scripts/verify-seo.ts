/**
 * Verification for sitemap and robots output: public content is listed once,
 * private content is excluded, and protected routes are disallowed.
 *
 * Run with: bun run verify:seo
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import {
  channels,
  playlists,
  series,
  videos,
} from "@/lib/db/schema/app-schema";
import sitemap from "@/app/sitemap";
import robots from "@/app/robots";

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
const EMAIL = "verify-seo@example.com";
await db.delete(users).where(eq(users.email, EMAIL));
if ((await signUp(EMAIL, "VerifySeoPass123!", "Seo")) !== 200) {
  console.error("Could not create test session.");
  process.exit(1);
}
const owner = await db.query.user.findFirst({ where: eq(users.email, EMAIL) });
if (!owner) {
  console.error("Could not load test user.");
  process.exit(1);
}

const handle = `verify-seo-${Date.now().toString().slice(-6)}`;
const [channel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: "Seo", handle })
  .returning();

const [withSeries] = await db
  .insert(series)
  .values({ channelId: channel.id, title: "Indexed series", description: "s" })
  .returning();
const [emptySeries] = await db
  .insert(series)
  .values({ channelId: channel.id, title: "Empty series", description: "e" })
  .returning();

const [publicVideo] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Public",
    visibility: "public",
    status: "ready",
    provider: "local",
    publishedAt: new Date(),
    seriesId: withSeries.id,
    seasonNumber: 1,
    episodeNumber: 1,
  })
  .returning();

const [draftVideo] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Draft",
    visibility: "private",
    status: "ready",
    provider: "local",
    seriesId: emptySeries.id,
  })
  .returning();

const [publicPlaylist] = await db
  .insert(playlists)
  .values({
    channelId: channel.id,
    title: "Public list",
    visibility: "public",
  })
  .returning();

const [privatePlaylist] = await db
  .insert(playlists)
  .values({
    channelId: channel.id,
    title: "Private list",
    visibility: "private",
  })
  .returning();

// ---------- sitemap ----------
const entries = await sitemap();
const urls = entries.map((entry) => entry.url);
const has = (suffix: string) => urls.some((url) => url.endsWith(suffix));

check("sitemap is non-empty", entries.length > 0, entries.length);
check("sitemap lists the home page", urls.includes(`${BASE}/`), urls.slice(0, 3));
check("sitemap lists the trending page", has("/trending"));
check("sitemap lists the shorts page", has("/shorts"));
check("sitemap lists the public video", has(`/watch/${publicVideo.id}`));
check("sitemap excludes private videos", !has(`/watch/${draftVideo.id}`));
check("sitemap lists the channel", has(`/channel/${handle}`));
check("sitemap lists the public playlist", has(`/playlists/${publicPlaylist.id}`));
check("sitemap excludes private playlists", !has(`/playlists/${privatePlaylist.id}`));
check("sitemap lists a series with public episodes", has(`/series/${withSeries.id}`));
check("sitemap excludes a series without public episodes", !has(`/series/${emptySeries.id}`));

check("every sitemap url is absolute", urls.every((url) => url.startsWith("http")));
check("sitemap urls are unique", new Set(urls).size === urls.length, urls.length - new Set(urls).size);
check(
  "video entries carry a lastModified",
  entries
    .filter((entry) => entry.url.endsWith(`/watch/${publicVideo.id}`))
    .every((entry) => entry.lastModified !== undefined),
);

// ---------- robots ----------
const rules = await robots();
const rule = Array.isArray(rules.rules) ? rules.rules[0] : rules.rules;
const disallow = Array.isArray(rule?.disallow) ? rule.disallow : [];
check("robots allows crawling", rule?.allow === "/", rule?.allow);
for (const path of [
  "/api/",
  "/settings/",
  "/studio",
  "/library",
  "/upload",
  "/history",
  "/subscriptions",
  "/saved",
  "/auth/",
]) {
  check(`robots disallows ${path}`, disallow.includes(path), disallow);
}
check(
  "robots does not block public playlists",
  !disallow.some((path) => path === "/playlists" || path === "/playlists/"),
  disallow,
);
check("robots does not block public channels", !disallow.includes("/channel/"));
check("robots does not block watch pages", !disallow.includes("/watch/"));
check("robots advertises the sitemap", rules.sitemap === `${BASE}/sitemap.xml`, rules.sitemap);

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

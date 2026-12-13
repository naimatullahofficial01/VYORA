/**
 * Verification for series, seasons and episodes.
 *
 * Run with: bun run verify:series
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, series, videos } from "@/lib/db/schema/app-schema";
import {
  getSeriesById,
  getSeriesContext,
  listChannelSeries,
  listSeriesEpisodes,
} from "@/lib/queries";
import { GET as seriesListGet, POST as seriesPost } from "@/app/api/series/route";
import { DELETE as seriesDelete, PATCH as seriesPatch } from "@/app/api/series/[id]/route";
import { PATCH as videoPatch } from "@/app/api/videos/[id]/route";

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

// ---------- seed ----------
const OWNER = "verify-series-owner@example.com";
const OTHER = "verify-series-other@example.com";
await db.delete(channels).where(eq(channels.handle, "verify-series-owner"));
await db.delete(channels).where(eq(channels.handle, "verify-series-other"));
await db.delete(users).where(eq(users.email, OWNER));
await db.delete(users).where(eq(users.email, OTHER));

const ownerSignup = await signUp(OWNER, "VerifySeriesPass123!", "Series Owner");
const otherSignup = await signUp(OTHER, "VerifySeriesPass123!", "Series Other");
if (ownerSignup.status !== 200 || otherSignup.status !== 200) {
  console.error("Could not create test sessions.");
  process.exit(1);
}

const owner = await db.query.user.findFirst({ where: eq(users.email, OWNER) });
const other = await db.query.user.findFirst({ where: eq(users.email, OTHER) });
if (!owner || !other) {
  console.error("Could not load test users.");
  process.exit(1);
}

const [ownerChannel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: "Series Owner", handle: "verify-series-owner" })
  .returning();
await db
  .insert(channels)
  .values({ userId: other.id, name: "Series Other", handle: "verify-series-other" })
  .returning();

// ---------- API: create ----------
const created = await seriesPost(
  request("/api/series", {
    method: "POST",
    cookie: ownerSignup.cookie,
    body: { title: "THE LAST SIGNAL", description: "A sci-fi anthology." },
  }),
);
const createdBody = (await created.json()) as { series?: { id: string; title: string } };
const seriesId = createdBody.series?.id;
check("owner creates a series -> 201", created.status === 201 && Boolean(seriesId), created.status);

const duplicate = await seriesPost(
  request("/api/series", {
    method: "POST",
    cookie: ownerSignup.cookie,
    body: { title: "THE LAST SIGNAL" },
  }),
);
check("duplicate series title -> 409", duplicate.status === 409, duplicate.status);

const anonCreate = await seriesPost(
  request("/api/series", { method: "POST", body: { title: "Anon" } }),
);
check("anonymous series creation -> 401", anonCreate.status === 401, anonCreate.status);

const emptyTitle = await seriesPost(
  request("/api/series", { method: "POST", cookie: ownerSignup.cookie, body: { title: "" } }),
);
check("empty series title -> 400", emptyTitle.status === 400, emptyTitle.status);

// ---------- API: list ----------
const listResponse = await seriesListGet(request("/api/series", { cookie: ownerSignup.cookie }));
const listBody = (await listResponse.json()) as { series?: { id: string; episodeCount: number }[] };
check(
  "owner lists their series",
  listBody.series?.some((row) => row.id === seriesId) ?? false,
  listBody.series,
);

const otherList = await seriesListGet(request("/api/series", { cookie: otherSignup.cookie }));
const otherListBody = (await otherList.json()) as { series?: { id: string }[] };
check(
  "another account does not see the series",
  !(otherListBody.series?.some((row) => row.id === seriesId) ?? false),
  otherListBody.series,
);

// ---------- episodes ----------
const episodeRows = await db
  .insert(videos)
  .values([
    {
      channelId: ownerChannel.id,
      title: "Episode 1",
      visibility: "public",
      status: "ready",
      provider: "local",
      publishedAt: new Date(Date.now() - 3000),
    },
    {
      channelId: ownerChannel.id,
      title: "Episode 2",
      visibility: "public",
      status: "ready",
      provider: "local",
      publishedAt: new Date(Date.now() - 2000),
    },
    {
      channelId: ownerChannel.id,
      title: "Episode 3",
      visibility: "public",
      status: "ready",
      provider: "local",
      publishedAt: new Date(Date.now() - 1000),
    },
    {
      channelId: ownerChannel.id,
      title: "A private draft",
      visibility: "private",
      status: "ready",
      provider: "local",
    },
  ])
  .returning();

const [ep1, ep2, ep3, draft] = episodeRows;

const assign = async (id: string, body: Record<string, unknown>) =>
  videoPatch(
    request(`/api/videos/${id}`, { method: "PATCH", cookie: ownerSignup.cookie, body }),
    { params: Promise.resolve({ id }) },
  );

check(
  "assign episode 1",
  (await assign(ep1.id, { seriesId, seasonNumber: 1, episodeNumber: 1 })).status === 200,
);
check(
  "assign episode 2",
  (await assign(ep2.id, { seriesId, seasonNumber: 1, episodeNumber: 2 })).status === 200,
);
check(
  "assign episode 3 to season 2",
  (await assign(ep3.id, { seriesId, seasonNumber: 2, episodeNumber: 1 })).status === 200,
);
check(
  "assign private draft",
  (await assign(draft.id, { seriesId, seasonNumber: 1, episodeNumber: 3 })).status === 200,
);

const intruderAssign = await videoPatch(
  request(`/api/videos/${ep1.id}`, {
    method: "PATCH",
    cookie: otherSignup.cookie,
    body: { seriesId },
  }),
  { params: Promise.resolve({ id: ep1.id }) },
);
check("another account cannot assign to the series", intruderAssign.status === 404, intruderAssign.status);

// ---------- reads ----------
const seriesRow = await getSeriesById(seriesId!);
check("series loads with channel info", seriesRow?.channelHandle === "verify-series-owner", seriesRow);

const episodes = await listSeriesEpisodes(seriesId!);
check(
  "only public ready episodes are listed",
  episodes.length === 3 && !episodes.some((row) => row.id === draft.id),
  episodes.map((row) => row.title),
);
check(
  "episodes ordered by season then episode",
  episodes.map((row) => row.title).join(",") === "Episode 1,Episode 2,Episode 3",
  episodes.map((row) => `${row.seasonNumber}:${row.episodeNumber}:${row.title}`),
);

const channelSeries = await listChannelSeries(ownerChannel.id);
const listed = channelSeries.find((row) => row.id === seriesId);
check("channel series counts published episodes", listed?.episodeCount === 3, listed);

const context = await getSeriesContext(ep2.id);
check("series context resolves for an episode", Boolean(context), context);
check("context reports position", context?.index === 1, context?.index);
check("context links previous episode", context?.previous?.id === ep1.id, context?.previous?.id);
check("context links next episode", context?.next?.id === ep3.id, context?.next?.id);

const firstContext = await getSeriesContext(ep1.id);
check("first episode has no previous", firstContext?.previous === null, firstContext?.previous);

const standaloneContext = await getSeriesContext(
  (
    await db
      .insert(videos)
      .values({
        channelId: ownerChannel.id,
        title: "Standalone",
        visibility: "public",
        status: "ready",
        provider: "local",
        publishedAt: new Date(),
      })
      .returning()
  )[0].id,
);
check("standalone video has no series context", standaloneContext === null, standaloneContext);

// ---------- update / delete guards ----------
const otherPatch = await seriesPatch(
  request(`/api/series/${seriesId}`, {
    method: "PATCH",
    cookie: otherSignup.cookie,
    body: { title: "Hijacked" },
  }),
  { params: Promise.resolve({ id: seriesId! }) },
);
check("another account cannot edit the series", otherPatch.status === 404, otherPatch.status);

const ownerPatch = await seriesPatch(
  request(`/api/series/${seriesId}`, {
    method: "PATCH",
    cookie: ownerSignup.cookie,
    body: { description: "Updated synopsis." },
  }),
  { params: Promise.resolve({ id: seriesId! }) },
);
check("owner edits the series", ownerPatch.status === 200, ownerPatch.status);

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, ownerChannel.id));
await db.delete(users).where(eq(users.id, owner.id));
await db.delete(users).where(eq(users.id, other.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

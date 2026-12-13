/**
 * Verification for the Studio CSV export: cell escaping, response headers,
 * ownership, range filtering and per-video aggregates.
 *
 * Run with: bun run verify:export
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import {
  channels,
  comments,
  videoReactions,
  videoViews,
  videos,
  watchHistory,
} from "@/lib/db/schema/app-schema";
import { csvResponse, toCsv } from "@/lib/csv";
import { GET as exportGet } from "@/app/api/studio/export/route";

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

function exportRequest(query = "", cookie?: string) {
  const headers = new Headers({ host: "localhost:4000" });
  if (cookie) headers.set("cookie", cookie);
  return exportGet(
    new Request(`${BASE}/api/studio/export${query}`, { headers }),
  );
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\r" && input[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i += 1;
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((entry) => entry.length > 1 || entry[0] !== "");
}

// ---------- escaping ----------
check("plain cells are unquoted", toCsv([["a", "b"]]) === "\uFEFFa,b\r\n");
check(
  "commas force quoting",
  toCsv([["a,b"]]) === '\uFEFF"a,b"\r\n',
  toCsv([["a,b"]]),
);
check(
  "quotes are doubled",
  toCsv([['say "hi"']]) === '\uFEFF"say ""hi"""\r\n',
  toCsv([['say "hi"']]),
);
check(
  "newlines are preserved inside quotes",
  toCsv([["line1\nline2"]]) === '\uFEFF"line1\nline2"\r\n',
  toCsv([["line1\nline2"]]),
);
check("null and undefined become empty", toCsv([[null, undefined, 0]]) === "\uFEFF,,0\r\n", toCsv([[null, undefined, 0]]));
check("numbers are stringified", toCsv([[42]]) === "\uFEFF42\r\n");
check("round trip through the parser", parseCsv(toCsv([["a,b", 'q"q', "x\ny"]]))[0]?.length === 3);

const response = csvResponse("a,b\r\n", "test.csv");
check("csv response type", response.headers.get("content-type") === "text/csv; charset=utf-8");
check(
  "csv response disposition",
  response.headers.get("content-disposition") === 'attachment; filename="test.csv"',
);

// ---------- seed ----------
const OWNER_EMAIL = "verify-export@example.com";
const OTHER_EMAIL = "verify-export-other@example.com";
const THIRD_EMAIL = "verify-export-third@example.com";

await db.delete(users).where(eq(users.email, OWNER_EMAIL));
await db.delete(users).where(eq(users.email, OTHER_EMAIL));
await db.delete(users).where(eq(users.email, THIRD_EMAIL));

const ownerSignUp = await signUp(OWNER_EMAIL, "VerifyExportPass123!", "Export");
const otherSignUp = await signUp(OTHER_EMAIL, "VerifyExportPass123!", "Other");
const thirdSignUp = await signUp(THIRD_EMAIL, "VerifyExportPass123!", "Third");
if (
  ownerSignUp.status !== 200 ||
  otherSignUp.status !== 200 ||
  thirdSignUp.status !== 200
) {
  console.error("Could not create test sessions.");
  process.exit(1);
}
const owner = await db.query.user.findFirst({ where: eq(users.email, OWNER_EMAIL) });
const other = await db.query.user.findFirst({ where: eq(users.email, OTHER_EMAIL) });
const third = await db.query.user.findFirst({ where: eq(users.email, THIRD_EMAIL) });
if (!owner || !other || !third) {
  console.error("Could not load test users.");
  process.exit(1);
}

const [channel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: "Export", handle: "verify-export" })
  .returning();
const [otherChannel] = await db
  .insert(channels)
  .values({ userId: other.id, name: "Other", handle: "verify-export-other" })
  .returning();

const [plainVideo] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: "Plain title",
    visibility: "public",
    status: "ready",
    provider: "local",
    format: "long",
    category: "technology",
    publishedAt: new Date(),
  })
  .returning();

const [trickyVideo] = await db
  .insert(videos)
  .values({
    channelId: channel.id,
    title: 'Tricky, "quoted" title',
    visibility: "unlisted",
    status: "ready",
    provider: "local",
    format: "short",
    category: "music",
    publishedAt: new Date(),
  })
  .returning();

await db.insert(videos).values({
  channelId: otherChannel.id,
  title: "Someone else's video",
  visibility: "public",
  status: "ready",
  provider: "local",
  publishedAt: new Date(),
});

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000);

await db.insert(videoViews).values([
  { videoId: plainVideo.id, viewerKey: "export-1", viewedAt: daysAgo(1) },
  { videoId: plainVideo.id, viewerKey: "export-2", viewedAt: daysAgo(3) },
  { videoId: plainVideo.id, viewerKey: "export-old", viewedAt: daysAgo(60) },
  { videoId: trickyVideo.id, viewerKey: "export-3", viewedAt: daysAgo(2) },
]);

await db.insert(videoReactions).values([
  { videoId: plainVideo.id, userId: owner.id, kind: "like" },
  { videoId: plainVideo.id, userId: other.id, kind: "like" },
  { videoId: plainVideo.id, userId: third.id, kind: "dislike" },
]);

await db.insert(comments).values([
  { videoId: plainVideo.id, authorId: other.id, body: "published", status: "published" },
  { videoId: plainVideo.id, authorId: other.id, body: "held", status: "held" },
]);

await db.insert(watchHistory).values({
  videoId: plainVideo.id,
  userId: other.id,
  positionSeconds: 45,
});

// ---------- route ----------
const anon = await exportRequest("?range=28");
check("anonymous export is rejected", anon.status === 401, anon.status);

const response28 = await exportRequest("?range=28", ownerSignUp.cookie);
check("owner export succeeds", response28.status === 200, response28.status);
check(
  "export is served as an attachment",
  (response28.headers.get("content-type") ?? "").startsWith("text/csv") &&
    (response28.headers.get("content-disposition") ?? "").includes("vyora-verify-export-28d"),
  response28.headers.get("content-disposition"),
);

const csvText = await response28.text();
const rows = parseCsv(csvText);
check("csv starts with a BOM", csvText.startsWith("\uFEFF"));
check("header has one column per field", rows[0]?.length === 13, rows[0]);
check("header names the range", rows[0]?.[7] === "views_28d", rows[0]);
check("one row per owned video", rows.length === 3, rows.length);

const byTitle = new Map(rows.slice(1).map((row) => [row[1], row]));
const plain = byTitle.get("Plain title");
check("plain video row exists", Boolean(plain));
check("range views exclude old views", plain?.[7] === "2", plain?.[7]);
check("all-time views include old views", plain?.[8] === "3", plain?.[8]);
check("likes counted", plain?.[9] === "2", plain?.[9]);
check("dislikes counted", plain?.[10] === "1", plain?.[10]);
check("only published comments counted", plain?.[11] === "1", plain?.[11]);
check("watch seconds summed", plain?.[12] === "45", plain?.[12]);

const tricky = byTitle.get('Tricky, "quoted" title');
check("quoted title round-trips", Boolean(tricky), [...byTitle.keys()]);
check("short format exported", tricky?.[4] === "short", tricky?.[4]);
check("unlisted visibility exported", tricky?.[3] === "unlisted", tricky?.[3]);

check(
  "other channels are never exported",
  !csvText.includes("Someone else's video"),
);

const week = await exportRequest("?range=7", ownerSignUp.cookie);
const weekRows = parseCsv(await week.text());
check("7-day header", weekRows[0]?.[7] === "views_7d", weekRows[0]?.[7]);

const fallback = await exportRequest("?range=999", ownerSignUp.cookie);
const fallbackRows = parseCsv(await fallback.text());
check("invalid range falls back to 28 days", fallbackRows[0]?.[7] === "views_28d", fallbackRows[0]?.[7]);

const otherExport = await exportRequest("", otherSignUp.cookie);
const otherRows = parseCsv(await otherExport.text());
check(
  "a channel only sees its own videos",
  otherRows.length === 2 && otherRows[1]?.[1] === "Someone else's video",
  otherRows,
);

// ---------- empty channel ----------
const emptyEmail = "verify-export-empty@example.com";
await db.delete(users).where(eq(users.email, emptyEmail));
const emptySignUp = await signUp(emptyEmail, "VerifyExportPass123!", "Empty");
const emptyExport = await exportRequest("?range=28", emptySignUp.cookie);
const emptyRows = parseCsv(await emptyExport.text());
check("channel with no videos exports just the header", emptyRows.length === 1, emptyRows.length);

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(channels).where(eq(channels.id, otherChannel.id));
await db.delete(users).where(eq(users.id, owner.id));
await db.delete(users).where(eq(users.id, other.id));
await db.delete(users).where(eq(users.id, third.id));
await db.delete(users).where(eq(users.email, emptyEmail));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

/**
 * Verification for the notifications centre: unread counts, the unread filter,
 * ordering and the API payload used by the bell.
 *
 * Run with: bun run verify:notification-center
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { notifications } from "@/lib/db/schema/app-schema";
import {
  countUnreadNotifications,
  listNotifications,
} from "@/lib/queries";
import { GET as notificationsGet } from "@/app/api/notifications/route";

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

const EMAIL = "verify-notification-center@example.com";
await db.delete(users).where(eq(users.email, EMAIL));

const signUpResult = await signUp(EMAIL, "VerifyNotifications123!", "Owner");
if (signUpResult.status !== 200) {
  console.error("Could not create test session.");
  process.exit(1);
}
const owner = await db.query.user.findFirst({ where: eq(users.email, EMAIL) });
if (!owner) {
  console.error("Could not load test user.");
  process.exit(1);
}

const now = Date.now();
await db.insert(notifications).values([
  {
    userId: owner.id,
    kind: "new_video",
    title: "New video: Alpha",
    body: "Alpha just went live",
    href: "/watch/alpha",
    createdAt: new Date(now - 3000),
  },
  {
    userId: owner.id,
    kind: "comment",
    title: "Someone commented",
    body: "Nice work",
    href: "/watch/beta",
    readAt: new Date(now - 2000),
    createdAt: new Date(now - 2000),
  },
  {
    userId: owner.id,
    kind: "reply",
    title: "Someone replied",
    body: "Thanks",
    href: "/watch/gamma",
    createdAt: new Date(now - 1000),
  },
]);

check("unread count is 2", (await countUnreadNotifications(owner.id)) === 2, await countUnreadNotifications(owner.id));

const all = await listNotifications(owner.id);
check("all returns every notification", all.length === 3, all.length);
check("all is newest first", all[0]?.title === "Someone replied", all[0]?.title);

const unread = await listNotifications(owner.id, { unreadOnly: true });
check("unread filter returns only unread", unread.length === 2, unread.length);
check(
  "unread filter excludes the read one",
  unread.every((row) => row.readAt === null),
  unread.map((row) => row.title),
);

const limited = await listNotifications(owner.id, { limit: 1 });
check("limit is honoured", limited.length === 1, limited.length);

const response = await notificationsGet(
  new Request(`${BASE}/api/notifications`, {
    headers: { host: "localhost:4000", cookie: signUpResult.cookie },
  }),
);
const body = (await response.json()) as {
  notifications?: unknown[];
  unreadCount?: number;
};
check("API GET succeeds", response.status === 200, response.status);
check("API reports unread count", body.unreadCount === 2, body.unreadCount);
check("API lists notifications", body.notifications?.length === 3, body.notifications?.length);

const anon = await notificationsGet(
  new Request(`${BASE}/api/notifications`, { headers: { host: "localhost:4000" } }),
);
check("anonymous is rejected", anon.status === 401, anon.status);

await db.delete(users).where(eq(users.id, owner.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

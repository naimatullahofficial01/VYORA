/**
 * Verification for search autocomplete: suggestions match video titles and
 * channels, respect visibility, dedupe, and enforce a minimum query length.
 *
 * Run with: bun run verify:suggest
 */
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user as users } from "@/lib/db/schema/auth-schema";
import { channels, videos } from "@/lib/db/schema/app-schema";
import { searchSuggestions } from "@/lib/queries";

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

const EMAIL = "verify-suggest@example.com";
await db.delete(users).where(eq(users.email, EMAIL));

if ((await signUp(EMAIL, "VerifySuggestPass123!", "Suggest")) !== 200) {
  console.error("Could not create test user.");
  process.exit(1);
}
const owner = await db.query.user.findFirst({ where: eq(users.email, EMAIL) });
if (!owner) {
  console.error("Could not load test user.");
  process.exit(1);
}

const token = `zsg${Date.now().toString(36)}`;
const [channel] = await db
  .insert(channels)
  .values({ userId: owner.id, name: `Zephyr ${token}`, handle: `zephyr-${token}` })
  .returning();

await db.insert(videos).values([
  {
    channelId: channel.id,
    title: `Zephyr guide ${token}`,
    status: "ready",
    visibility: "public",
    publishedAt: new Date(),
  },
  {
    channelId: channel.id,
    title: `Zephyr secret ${token}`,
    status: "ready",
    visibility: "private",
    publishedAt: new Date(),
  },
  {
    channelId: channel.id,
    title: `Zephyr draft ${token}`,
    status: "processing",
    visibility: "public",
  },
]);

// ---------- minimum length ----------
const tooShort = await searchSuggestions("z");
check("ignores one-character queries", tooShort.length === 0, tooShort);
const blank = await searchSuggestions("   ");
check("ignores blank queries", blank.length === 0, blank);

// ---------- matching ----------
const hits = await searchSuggestions("zephyr", 10);
const labels = hits.map((hit) => hit.label);
check("suggests the public video", labels.includes(`Zephyr guide ${token}`), labels);
check("suggests the channel", labels.includes(`Zephyr ${token}`), labels);
check(
  "excludes private videos",
  !labels.includes(`Zephyr secret ${token}`),
  labels,
);
check(
  "excludes non-ready videos",
  !labels.includes(`Zephyr draft ${token}`),
  labels,
);
check(
  "channel suggestions carry a handle",
  hits.find((hit) => hit.label === `Zephyr ${token}`)?.handle === channel.handle,
  hits,
);
check(
  "every suggestion is unique",
  new Set(labels).size === labels.length,
  labels,
);

// ---------- limit ----------
const limited = await searchSuggestions("zephyr", 1);
check("honours the limit", limited.length === 1, limited);

// ---------- miss ----------
const miss = await searchSuggestions("qqqzzzxxxx", 10);
check("returns nothing for an unrelated query", miss.length === 0, miss);

// ---------- cleanup ----------
await db.delete(channels).where(eq(channels.id, channel.id));
await db.delete(users).where(eq(users.id, owner.id));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

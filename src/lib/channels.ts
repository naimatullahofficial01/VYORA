import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { channels } from "@/lib/db/schema/app-schema";

function slugifyHandle(name: string) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .slice(0, 30) || "channel"
  );
}

export async function getOrCreateChannel(userId: string, fallbackName: string) {
  const existing = await db.query.channels.findFirst({
    where: eq(channels.userId, userId),
  });
  if (existing) return existing;

  const base = slugifyHandle(fallbackName);
  let handle = base;
  let suffix = 1;
  while (await db.query.channels.findFirst({ where: eq(channels.handle, handle) })) {
    suffix += 1;
    handle = `${base}-${suffix}`;
  }

  const [created] = await db
    .insert(channels)
    .values({ userId, name: fallbackName, handle })
    .returning();
  return created;
}

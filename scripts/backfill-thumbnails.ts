/**
 * Backfills responsive thumbnail variants for videos processed before variant
 * generation existed.
 *
 * Run with: bun run backfill:thumbnails
 */
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import {
  STORAGE_ROOT,
  ensureDir,
} from "@/lib/video/storage";
import { generateThumbnailVariants } from "@/lib/video/thumbnails";

const videosRoot = path.join(STORAGE_ROOT, "videos");

async function isFile(filePath: string) {
  try {
    return (await stat(filePath)).isFile();
  } catch {
    return false;
  }
}

await ensureDir(videosRoot);
const entries = await readdir(videosRoot, { withFileTypes: true });
let processed = 0;
let skipped = 0;

for (const entry of entries) {
  if (!entry.isDirectory()) continue;
  const dir = path.join(videosRoot, entry.name);
  const base = path.join(dir, "thumbnail.jpg");
  if (!(await isFile(base))) {
    skipped += 1;
    continue;
  }
  const written = await generateThumbnailVariants(base, dir);
  processed += 1;
  console.log(`${entry.name}: ${written.join(", ") || "no variants (source too small)"}`);
}

console.log(`\nBackfilled ${processed} video(s); ${skipped} without a thumbnail.`);
export {};

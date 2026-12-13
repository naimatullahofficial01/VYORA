/**
 * Verification for responsive thumbnail variants: variant generation skips
 * upscaling, and the thumbnail endpoint serves the requested size with a
 * sensible fallback.
 *
 * Run with: bun run verify:thumbnails
 */
import { copyFile, mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import {
  STORAGE_ROOT,
  ensureDir,
  videoDir,
} from "@/lib/video/storage";
import {
  generateThumbnailVariants,
  isThumbnailSize,
  probeImageWidth,
  thumbnailVariantPath,
} from "@/lib/video/thumbnails";
import { GET as thumbnailGet } from "@/app/api/videos/[id]/thumbnail/route";

let failures = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (!condition) failures += 1;
  console.log(
    `${condition ? "PASS" : "FAIL"} ${label}${condition ? "" : ` -> ${JSON.stringify(detail)}`}`,
  );
}

async function sizeOf(filePath: string) {
  try {
    return (await stat(filePath)).size;
  } catch {
    return null;
  }
}

function getThumbnail(videoId: string, query = "") {
  return thumbnailGet(
    new Request(`http://localhost:4000/api/videos/${videoId}/thumbnail${query}`),
    { params: Promise.resolve({ id: videoId }) },
  );
}

// ---------- size guards ----------
check("sm is a known size", isThumbnailSize("sm"));
check("lg is a known size", isThumbnailSize("lg"));
check("unknown size rejected", !isThumbnailSize("xl"));
check("null size rejected", !isThumbnailSize(null));

// ---------- fixture ----------
const fixtureId = `verify-thumb-${Date.now()}`;
const fixtureDir = videoDir(fixtureId);
const baseSource = path.join(
  STORAGE_ROOT,
  "videos",
  "020192db-bb0c-4539-9795-c3fa072750c8",
  "thumbnail.jpg",
);

await ensureDir(fixtureDir);
await copyFile(baseSource, path.join(fixtureDir, "thumbnail.jpg"));

const baseWidth = await probeImageWidth(path.join(fixtureDir, "thumbnail.jpg"));
check("fixture thumbnail has a readable width", baseWidth === 640, baseWidth);

const written = await generateThumbnailVariants(
  path.join(fixtureDir, "thumbnail.jpg"),
  fixtureDir,
);
check("variants generated for a 640px source", written.length > 0, written);
check("no variant wider than the source", written.includes("lg") === false, written);

const smWidth = await probeImageWidth(thumbnailVariantPath(fixtureDir, "sm"));
check("sm variant is 320px wide", smWidth === 320, smWidth);

const mdWidth = await probeImageWidth(thumbnailVariantPath(fixtureDir, "md"));
check("md variant keeps the source width", mdWidth === 640, mdWidth);

check(
  "sm variant is smaller on disk than the base",
  ((await sizeOf(thumbnailVariantPath(fixtureDir, "sm"))) ?? Infinity) <
    ((await sizeOf(path.join(fixtureDir, "thumbnail.jpg"))) ?? 0),
);

// ---------- endpoint ----------
const sm = await getThumbnail(fixtureId, "?size=sm");
const smBytes = new Uint8Array(await sm.arrayBuffer());
check("sm request succeeds", sm.status === 200, sm.status);
check("sm response is a jpeg", sm.headers.get("content-type") === "image/jpeg");
check(
  "sm response is a real jpeg",
  smBytes.length > 0 && smBytes[0] === 0xff && smBytes[1] === 0xd8,
  [...smBytes.slice(0, 2)],
);
check(
  "sm content-length matches the variant",
  sm.headers.get("content-length") === String(await sizeOf(thumbnailVariantPath(fixtureDir, "sm"))),
  sm.headers.get("content-length"),
);

const md = await getThumbnail(fixtureId, "?size=md");
check("md request succeeds", md.status === 200, md.status);

const plain = await getThumbnail(fixtureId);
const plainBytes = new Uint8Array(await plain.arrayBuffer());
check(
  "unparameterised request serves the base image",
  plain.status === 200 && plainBytes.length === (await sizeOf(path.join(fixtureDir, "thumbnail.jpg"))),
  plain.status,
);

const lgFallback = await getThumbnail(fixtureId, "?size=lg");
const lgBytes = new Uint8Array(await lgFallback.arrayBuffer());
check(
  "missing large variant falls back to the base image",
  lgFallback.status === 200 &&
    lgBytes.length === (await sizeOf(path.join(fixtureDir, "thumbnail.jpg"))),
  lgFallback.status,
);

const invalid = await getThumbnail(fixtureId, "?size=huge");
check("invalid size is a 400", invalid.status === 400, invalid.status);

const missing = await getThumbnail("00000000-0000-0000-0000-000000000000");
check("video without a thumbnail is a 404", missing.status === 404, missing.status);

// ---------- cleanup ----------
await rm(fixtureDir, { recursive: true, force: true });
await rm(path.join(STORAGE_ROOT, "videos", "verify-thumb-missing"), {
  recursive: true,
  force: true,
});
await mkdir(STORAGE_ROOT, { recursive: true });

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

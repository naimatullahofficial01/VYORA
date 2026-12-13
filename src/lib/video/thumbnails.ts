import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { ensureDir } from "./storage";
import { FFMPEG, FFPROBE } from "./transcode";

const exec = promisify(execFile);

export const THUMBNAIL_VARIANTS = {
  sm: 320,
  md: 640,
  lg: 1280,
} as const;

export type ThumbnailSize = keyof typeof THUMBNAIL_VARIANTS;

export function isThumbnailSize(value: string | null): value is ThumbnailSize {
  return value !== null && value in THUMBNAIL_VARIANTS;
}

export function thumbnailVariantPath(dir: string, size: ThumbnailSize) {
  return path.join(dir, `thumbnail-${size}.jpg`);
}

export async function probeImageWidth(filePath: string) {
  const { stdout } = await exec(FFPROBE, [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=width",
    "-of",
    "csv=p=0",
    filePath,
  ]);
  const width = Number.parseInt(stdout.trim().split(",")[0] ?? "", 10);
  return Number.isFinite(width) && width > 0 ? width : null;
}

/**
 * Scales an existing thumbnail down to each named width. Variants wider than
 * the source are skipped rather than upscaled, so a 640px thumbnail does not
 * produce a blurry 1280px "large" image. Returns the sizes actually written.
 */
export async function generateThumbnailVariants(
  basePath: string,
  dir: string,
): Promise<ThumbnailSize[]> {
  const sourceWidth = await probeImageWidth(basePath);
  if (!sourceWidth) return [];

  await ensureDir(dir);
  const written: ThumbnailSize[] = [];

  for (const [size, target] of Object.entries(THUMBNAIL_VARIANTS) as [
    ThumbnailSize,
    number,
  ][]) {
    if (target > sourceWidth) continue;
    const output = thumbnailVariantPath(dir, size);
    await exec(FFMPEG, [
      "-y",
      "-i",
      basePath,
      "-vf",
      `scale=${target}:-2`,
      "-q:v",
      "4",
      output,
    ]);
    written.push(size);
  }

  return written;
}

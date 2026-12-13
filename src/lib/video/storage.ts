import { mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";

export const STORAGE_ROOT = path.join(process.cwd(), ".storage");

export function videoDir(videoId: string) {
  return path.join(STORAGE_ROOT, "videos", videoId);
}

export function captionsDir(videoId: string) {
  return path.join(STORAGE_ROOT, "captions", videoId);
}

export function captionFile(videoId: string, language: string) {
  const safe = language.replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(captionsDir(videoId), `${safe}.vtt`);
}

export async function ensureDir(dir: string) {
  await mkdir(dir, { recursive: true });
}

export async function writeBuffer(filePath: string, data: Buffer | Uint8Array) {
  await ensureDir(path.dirname(filePath));
  await writeFile(filePath, data);
}

export async function removeDir(dir: string) {
  await rm(dir, { recursive: true, force: true });
}

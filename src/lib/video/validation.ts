export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;

const ALLOWED_EXTENSIONS = new Set([
  "mp4",
  "m4v",
  "mov",
  "webm",
  "mkv",
  "avi",
  "ogv",
]);

const ALLOWED_CONTENT_TYPES = new Set([
  "video/mp4",
  "video/x-m4v",
  "video/quicktime",
  "video/webm",
  "video/x-matroska",
  "video/x-msvideo",
  "video/avi",
  "video/ogg",
]);

export function extensionOf(fileName: string) {
  const match = /\.([a-z0-9]+)$/i.exec(fileName);
  return match ? match[1].toLowerCase() : "";
}

export function validateUpload(input: {
  fileName: string;
  contentType: string;
  sizeBytes?: number | null;
}): string | null {
  const extension = extensionOf(input.fileName);
  if (!ALLOWED_EXTENSIONS.has(extension)) {
    return "Upload an MP4, MOV, WebM, MKV, AVI or OGV file.";
  }

  const contentType = input.contentType.trim().toLowerCase();
  if (contentType && !ALLOWED_CONTENT_TYPES.has(contentType)) {
    return "That file type is not a supported video format.";
  }

  if (
    typeof input.sizeBytes === "number" &&
    input.sizeBytes > MAX_UPLOAD_BYTES
  ) {
    return "Files must be 2 GB or smaller.";
  }

  return null;
}

export function looksLikeVideo(data: Uint8Array): boolean {
  if (data.byteLength < 12) return false;

  const ascii = (start: number, end: number) =>
    String.fromCharCode(...data.subarray(start, end));

  if (ascii(4, 8) === "ftyp") return true;
  if (data[0] === 0x1a && data[1] === 0x45 && data[2] === 0xdf && data[3] === 0xa3) {
    return true;
  }
  if (ascii(0, 4) === "OggS") return true;
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "AVI ") return true;

  return false;
}

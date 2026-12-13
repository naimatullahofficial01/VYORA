/**
 * End-to-end check of the Phase 1 video pipeline after the Phase 01 changes:
 * create → upload bytes → transcode → adaptive HLS → playback.
 *
 * Run with: bun run scripts/verify-pipeline.ts /tmp/test-video.mp4
 */
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const BASE = "http://localhost:4000";
const filePath = process.argv[2] ?? "/tmp/test-video.mp4";

let failures = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (!condition) failures += 1;
  console.log(
    `${condition ? "PASS" : "FAIL"} ${label}${condition ? "" : ` -> ${JSON.stringify(detail)}`}`,
  );
}

if (!existsSync(filePath)) {
  console.error(`No file at ${filePath}`);
  process.exit(1);
}

const signIn = await fetch(`${BASE}/api/auth/sign-in/email`, {
  method: "POST",
  headers: { "content-type": "application/json", host: "localhost:4000" },
  body: JSON.stringify({
    email: "owner@example.com",
    password: "OwnerPass123!",
  }),
});
const cookie = (signIn.headers.getSetCookie?.() ?? [])
  .map((value) => value.split(";")[0])
  .join("; ");
check("signed in", signIn.status === 200, signIn.status);

const bytes = await readFile(filePath);

const create = await fetch(`${BASE}/api/videos`, {
  method: "POST",
  headers: { "content-type": "application/json", cookie, host: "localhost:4000" },
  body: JSON.stringify({
    title: "Pipeline verification clip",
    description: "A short synthetic clip used by the verification script.",
    fileName: "test-video.mp4",
    contentType: "video/mp4",
    sizeBytes: bytes.byteLength,
    visibility: "private",
  }),
});
check("POST /api/videos succeeds", create.status === 200, create.status);

const created = (await create.json()) as {
  videoId?: string;
  provider?: string;
  upload?: { uploadUrl?: string; method?: string; headers?: Record<string, string> };
};
const videoId = created.videoId;
check("video id returned", Boolean(videoId), created);
check("local provider is active", created.provider === "local", created.provider);

if (!videoId || !created.upload?.uploadUrl) {
  console.log("\nNO UPLOAD TARGET — skipping the pipeline check.");
  process.exit(1);
}

const upload = await fetch(`${BASE}${created.upload.uploadUrl}`, {
  method: created.upload.method ?? "PUT",
  headers: {
    cookie,
    host: "localhost:4000",
    "content-type": "video/mp4",
    ...(created.upload.headers ?? {}),
  },
  body: new Uint8Array(bytes),
});
check("raw upload succeeds", upload.ok, upload.status);

const processResponse = await fetch(`${BASE}/api/videos/${videoId}/process`, {
  method: "POST",
  headers: { cookie, host: "localhost:4000" },
});
check("POST /process succeeds", processResponse.status === 200, processResponse.status);

const detail = await fetch(`${BASE}/api/videos/${videoId}`, {
  headers: { cookie, host: "localhost:4000" },
});
const payload = (await detail.json()) as {
  video?: { status?: string; playbackUrl?: string; thumbnailUrl?: string };
};
check("video is ready", payload.video?.status === "ready", payload.video?.status);
check("playback url is set", Boolean(payload.video?.playbackUrl), payload.video);
check("thumbnail is set", Boolean(payload.video?.thumbnailUrl), payload.video);

if (payload.video?.playbackUrl) {
  const master = await fetch(`${BASE}${payload.video.playbackUrl}`);
  const masterBody = await master.text();
  check("HLS master playlist is served", master.ok, master.status);
  check(
    "master playlist lists renditions",
    masterBody.includes(".m3u8"),
    masterBody.slice(0, 160),
  );

  const variant = masterBody
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.endsWith(".m3u8") && !line.includes("master"));
  if (variant) {
    const variantResponse = await fetch(
      `${BASE}/api/videos/${videoId}/hls/${variant.replace(/^\//, "")}`,
    );
    check("variant playlist is served", variantResponse.ok, variantResponse.status);
  } else {
    check("master playlist lists renditions", false, masterBody.slice(0, 200));
  }
}

if (payload.video?.thumbnailUrl) {
  const thumbnail = await fetch(`${BASE}${payload.video.thumbnailUrl}`);
  check("thumbnail is served", thumbnail.ok, thumbnail.status);
}

// The watch page must render for the owner.
const watch = await fetch(`${BASE}/watch/${videoId}`, {
  headers: { cookie, host: "localhost:4000" },
});
check("watch page renders", watch.ok, watch.status);

// Clean up so the verification run leaves no stray rows.
const removed = await fetch(`${BASE}/api/videos/${videoId}`, {
  method: "DELETE",
  headers: { cookie, host: "localhost:4000" },
});
check("cleanup deletes the video", removed.ok, removed.status);

console.log(
  failures === 0 ? "\nPIPELINE VERIFIED" : `\n${failures} PIPELINE CHECK(S) FAILED`,
);
process.exit(failures === 0 ? 0 : 1);

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { existsSync } from "node:fs";
import { ensureDir } from "./storage";

const exec = promisify(execFile);

function resolveBinary(candidates: string[], fallback: string) {
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return fallback;
}

export const FFMPEG = resolveBinary(
  [
    path.join(process.cwd(), "node_modules/ffmpeg-static/ffmpeg"),
    path.join(process.cwd(), "node_modules/@ffmpeg-installer/ffmpeg/ffmpeg"),
  ],
  "ffmpeg",
);

export const FFPROBE = resolveBinary(
  [
    path.join(
      process.cwd(),
      "node_modules/ffprobe-static/bin/linux/x64/ffprobe",
    ),
    path.join(
      process.cwd(),
      "node_modules/ffprobe-static/bin/linux/arm64/ffprobe",
    ),
    path.join(
      process.cwd(),
      "node_modules/ffprobe-static/bin/darwin/x64/ffprobe",
    ),
  ],
  "ffprobe",
);

export type SourceInfo = {
  durationSeconds: number;
  width: number;
  height: number;
  hasAudio: boolean;
};

export async function probeSource(filePath: string): Promise<SourceInfo> {
  const { stdout } = await exec(FFPROBE, [
    "-v",
    "error",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    filePath,
  ]);

  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
    }>;
  };

  const video = parsed.streams?.find((s) => s.codec_type === "video");
  const audio = parsed.streams?.find((s) => s.codec_type === "audio");

  return {
    durationSeconds: Math.round(Number(parsed.format?.duration ?? 0)),
    width: video?.width ?? 0,
    height: video?.height ?? 0,
    hasAudio: Boolean(audio),
  };
}

const LADDER = [
  { name: "1080p", height: 1080, bitrate: "5000k", maxrate: "5350k", bufsize: "7500k" },
  { name: "720p", height: 720, bitrate: "2800k", maxrate: "2996k", bufsize: "4200k" },
  { name: "480p", height: 480, bitrate: "1400k", maxrate: "1498k", bufsize: "2100k" },
  { name: "360p", height: 360, bitrate: "800k", maxrate: "856k", bufsize: "1200k" },
];

export type TranscodeResult = {
  durationSeconds: number;
  width: number;
  height: number;
  renditions: Array<{ name: string; width: number; height: number; bitrate: number }>;
};

export async function transcodeToHls(
  inputPath: string,
  outputDir: string,
): Promise<TranscodeResult> {
  const info = await probeSource(inputPath);
  await ensureDir(outputDir);

  const renditions = LADDER.filter((r) => info.height === 0 || r.height <= info.height);
  const chosen = renditions.length > 0 ? renditions : [LADDER[LADDER.length - 1]];

  const splitOutputs = chosen.map((_, j) => `[v${j}src]`).join("");
  const scaleFilters = chosen
    .map((variant, j) => `[v${j}src]scale=-2:${variant.height}[v${j}out]`)
    .join(";");
  const filterComplex = `[0:v]split=${chosen.length}${splitOutputs};${scaleFilters}`;

  const args: string[] = [
    "-y",
    "-i",
    inputPath,
    "-filter_complex",
    filterComplex,
  ];

  chosen.forEach((r, i) => {
    args.push(
      "-map",
      `[v${i}out]`,
      "-c:v:" + i,
      "libx264",
      "-profile:v:" + i,
      "main",
      "-preset",
      "veryfast",
      "-b:v:" + i,
      r.bitrate,
      "-maxrate:v:" + i,
      r.maxrate,
      "-bufsize:v:" + i,
      r.bufsize,
    );
    if (info.hasAudio) {
      args.push("-map", "0:a:0", "-c:a:" + i, "aac", "-b:a:" + i, "128k", "-ac:a:" + i, "2");
    }
  });

  const varStreamMap = chosen
    .map((r, i) => `v:${i}${info.hasAudio ? `,a:${i}` : ""},name:${r.name}`)
    .join(" ");

  args.push(
    "-f",
    "hls",
    "-hls_time",
    "4",
    "-hls_playlist_type",
    "vod",
    "-hls_flags",
    "independent_segments",
    "-hls_segment_filename",
    path.join(outputDir, "stream_%v", "seg_%04d.ts"),
    "-master_pl_name",
    "master.m3u8",
    "-var_stream_map",
    varStreamMap,
    path.join(outputDir, "stream_%v", "index.m3u8"),
  );

  await exec(FFMPEG, args, { maxBuffer: 1024 * 1024 * 64 });

  const probe = await probeSource(path.join(outputDir, "stream_0", "seg_0001.ts")).catch(
    () => null,
  );

  return {
    durationSeconds: info.durationSeconds,
    width: probe?.width ?? chosen[0].height,
    height: probe?.height ?? chosen[0].height,
    renditions: chosen.map((r) => ({
      name: r.name,
      width: 0,
      height: r.height,
      bitrate: Number.parseInt(r.bitrate, 10),
    })),
  };
}

export async function extractThumbnail(inputPath: string, outputPath: string) {
  await ensureDir(path.dirname(outputPath));
  await exec(FFMPEG, [
    "-y",
    "-ss",
    "1",
    "-i",
    inputPath,
    "-frames:v",
    "1",
    "-q:v",
    "3",
    outputPath,
  ]).catch(async () => {
    await exec(FFMPEG, [
      "-y",
      "-i",
      inputPath,
      "-frames:v",
      "1",
      "-q:v",
      "3",
      outputPath,
    ]);
  });
}

export async function extractWaveform(inputPath: string, outputPath: string) {
  await ensureDir(path.dirname(outputPath));
  await exec(FFMPEG, [
    "-y",
    "-i",
    inputPath,
    "-filter_complex",
    "showwavespic=s=1200x120:colors=#e11d48",
    "-frames:v",
    "1",
    outputPath,
  ]);
}

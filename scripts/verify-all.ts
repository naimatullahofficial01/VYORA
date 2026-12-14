/**
 * Runs every route-level verification script in sequence and summarises the
 * result. `verify:pipeline` is excluded because it needs a running dev server
 * on port 4000.
 *
 * Run with: bun run verify:all
 */
import { spawn } from "node:child_process";

const SCRIPTS = [
  "verify",
  "verify:phase02",
  "verify:phase03",
  "verify:phase04",
  "verify:shorts",
  "verify:security",
  "verify:studio",
  "verify:ratelimit",
  "verify:lifecycle",
  "verify:series",
  "verify:discovery",
  "verify:studio-range",
  "verify:moderation",
  "verify:indexes",
  "verify:traffic",
  "verify:thumbnails",
  "verify:notifications",
  "verify:export",
  "verify:comments",
  "verify:comment-likes",
  "verify:comment-like-notify",
  "verify:feeds",
  "verify:seo",
  "verify:search",
  "verify:library",
  "verify:playlist-context",
  "verify:playlist-edge",
  "verify:history",
  "verify:progress",
  "verify:saved-order",
  "verify:shortcuts",
  "verify:timestamp",
  "verify:shuffle",
  "verify:notification-center",
  "verify:comment-top",
  "verify:trending",
  "verify:chapters",
  "verify:admin",
  "verify:suggest",
];

type Result = { name: string; ok: boolean; code: number; tail: string };

function runScript(name: string) {
  return new Promise<{ output: string; code: number }>((resolve) => {
    const child = spawn("bun", ["run", name], {
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      output += String(chunk);
    });
    child.on("close", (code) => resolve({ output, code: code ?? 1 }));
  });
}

const results: Result[] = [];

for (const name of SCRIPTS) {
  process.stdout.write(`\n=== ${name} ===\n`);
  const { output, code } = await runScript(name);
  const lines = output.trim().split("\n");
  const summaryLine =
    [...lines].reverse().find((line) => /ALL CHECKS|CHECK\(S\) FAILED/.test(line)) ??
    lines.slice(-1)[0] ??
    "";
  results.push({ name, ok: code === 0, code, tail: summaryLine.trim() });
  process.stdout.write(`${output.trim()}\n`);
}

const failed = results.filter((result) => !result.ok);

console.log("\n========== SUMMARY ==========");
for (const result of results) {
  console.log(`${result.ok ? "PASS" : "FAIL"}  ${result.name.padEnd(22)} ${result.tail}`);
}
console.log(
  `\n${results.length - failed.length}/${results.length} suites passed.`,
);

process.exit(failed.length === 0 ? 0 : 1);

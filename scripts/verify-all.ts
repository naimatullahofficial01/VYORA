/**
 * Runs every route-level verification script in sequence and summarises the
 * result. `verify:pipeline` is excluded because it needs a running dev server
 * on port 4000.
 *
 * Run with: bun run verify:all
 */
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
];

type Result = { name: string; ok: boolean; code: number; tail: string };

const results: Result[] = [];

for (const name of SCRIPTS) {
  process.stdout.write(`\n=== ${name} ===\n`);
  const proc = Bun.spawn(["bun", "run", name], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  const output = `${stdout}${stderr}`;
  const lines = output.trim().split("\n");
  const summaryLine =
    [...lines].reverse().find((line) => /ALL CHECKS|CHECK\(S\) FAILED/.test(line)) ??
    lines.slice(-1)[0] ??
    "";
  const tail = summaryLine.trim();
  results.push({ name, ok: code === 0, code, tail });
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

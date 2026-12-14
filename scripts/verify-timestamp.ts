/**
 * Verification for timestamped watch deep links: `?t=` seconds are parsed
 * defensively so a malformed link never jumps to a negative or NaN position.
 *
 * Run with: bun run verify:timestamp
 */
import { parseStartSeconds } from "@/lib/watch";

let failures = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (!condition) failures += 1;
  console.log(
    `${condition ? "PASS" : "FAIL"} ${label}${condition ? "" : ` -> ${JSON.stringify(detail)}`}`,
  );
}

check("parses a plain integer", parseStartSeconds("90") === 90, parseStartSeconds("90"));
check("parses a numeric string with whitespace", parseStartSeconds(" 42 ") === 42, parseStartSeconds(" 42 "));
check("floors a decimal", parseStartSeconds("12.9") === 12, parseStartSeconds("12.9"));
check("rejects zero", parseStartSeconds("0") === null, parseStartSeconds("0"));
check("rejects negatives", parseStartSeconds("-30") === null, parseStartSeconds("-30"));
check("rejects text", parseStartSeconds("abc") === null, parseStartSeconds("abc"));
check("rejects empty", parseStartSeconds("") === null, parseStartSeconds(""));
check("rejects null", parseStartSeconds(null) === null, parseStartSeconds(null));
check("rejects undefined", parseStartSeconds(undefined) === null, parseStartSeconds(undefined));
check("accepts a long video position", parseStartSeconds("7200") === 7200, parseStartSeconds("7200"));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

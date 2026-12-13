/**
 * Verification for video chapters: parsing timestamp lists from descriptions
 * and formatting timestamps. Pure-function checks, no database required.
 *
 * Run with: bun run verify:chapters
 */
import { parseChapters, formatTimestamp } from "@/lib/chapters";

let failures = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (!condition) failures += 1;
  console.log(
    `${condition ? "PASS" : "FAIL"} ${label}${condition ? "" : ` -> ${JSON.stringify(detail)}`}`,
  );
}

// ---------- parsing ----------
const simple = parseChapters(
  ["0:00 Intro", "1:30 Getting started", "5:12 Advanced tips"].join("\n"),
);
check("parses three chapters", simple.length === 3, simple);
check("keeps titles", simple[1]?.title === "Getting started", simple[1]);
check("converts mm:ss to seconds", simple[1]?.startSeconds === 90, simple[1]);

const single = parseChapters("0:00 Only one");
check("rejects a single timestamp", single.length === 0, single);

const notAtZero = parseChapters("0:30 First\n1:30 Second");
check("rejects lists not starting at 0:00", notAtZero.length === 0, notAtZero);

const outOfOrder = parseChapters(
  ["0:00 Intro", "2:00 Middle", "1:00 Late", "3:00 End"].join("\n"),
);
check("ignores out-of-order entries", outOfOrder.length === 3, outOfOrder);
check(
  "keeps strictly increasing order",
  outOfOrder.map((c) => c.startSeconds).join(",") === "0,120,180",
  outOfOrder,
);

const noTitles = parseChapters("0:00\n0:45\n1:20");
check("defaults missing titles", noTitles[1]?.title === "Chapter 2", noTitles);

const hours = parseChapters("0:00 Start\n1:02:03 Deep dive");
check("parses h:mm:ss format", hours[1]?.startSeconds === 3723, hours[1]);

const blankLines = parseChapters("\n\n0:00 Intro\n\n  0:30 Part two  \n\n");
check("tolerates blank lines and whitespace", blankLines.length === 2, blankLines);

const empty = parseChapters("");
check("returns nothing for empty description", empty.length === 0, empty);
check("returns nothing for null", parseChapters(null).length === 0);
check("returns nothing for undefined", parseChapters(undefined).length === 0);

const mixed = parseChapters(
  ["Intro text", "0:00 Welcome", "some prose", "2:10 Topic", "Outro"].join("\n"),
);
check("ignores non-timestamp lines", mixed.length === 2, mixed);

// ---------- formatting ----------
check("formats sub-minute", formatTimestamp(5) === "0:05", formatTimestamp(5));
check("formats minutes", formatTimestamp(90) === "1:30", formatTimestamp(90));
check("formats hours", formatTimestamp(3723) === "1:02:03", formatTimestamp(3723));
check("floors fractional seconds", formatTimestamp(59.9) === "0:59", formatTimestamp(59.9));
check("clamps negatives", formatTimestamp(-10) === "0:00", formatTimestamp(-10));

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

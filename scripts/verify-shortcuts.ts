/**
 * Verification for the keyboard shortcuts reference page: it renders without a
 * session and lists every shortcut the app actually implements.
 *
 * Run with: bun run verify:shortcuts
 */
import { renderToStaticMarkup } from "react-dom/server";
import ShortcutsPage, { metadata } from "@/app/shortcuts/page";

let failures = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (!condition) failures += 1;
  console.log(
    `${condition ? "PASS" : "FAIL"} ${label}${condition ? "" : ` -> ${JSON.stringify(detail)}`}`,
  );
}

const html = renderToStaticMarkup(ShortcutsPage());

check("page has a title", metadata.title === "Keyboard shortcuts", metadata.title);
check("page renders a heading", html.includes("Keyboard shortcuts"), html.length);
check("documents the search shortcut", html.includes("Focus the search box"), "");
check("documents the command palette", html.includes("command palette"), "");
check("documents play/pause", html.includes("Play or pause"), "");
check("documents the 10-second jump", html.includes("Forward 10 seconds"), "");
check("documents caption toggling", html.includes("Toggle captions"), "");
check("documents percentage jumps", html.includes("Jump to a percentage"), "");
check("renders kbd keycaps", html.includes("<kbd"), "");

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

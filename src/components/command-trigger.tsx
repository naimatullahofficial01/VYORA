"use client";

import { Search } from "lucide-react";

export function CommandTrigger() {
  return (
    <button
      type="button"
      onClick={() => {
        window.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "k",
            metaKey: true,
            bubbles: true,
          }),
        );
      }}
      aria-label="Open command palette"
      className="hidden items-center gap-2 rounded-full border bg-secondary/60 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground md:flex"
    >
      <Search className="size-3.5" />
      <span>Search</span>
      <kbd className="rounded border bg-background px-1 py-0.5 font-mono text-[10px]">
        ⌘K
      </kbd>
    </button>
  );
}

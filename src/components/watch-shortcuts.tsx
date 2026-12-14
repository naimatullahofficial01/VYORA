"use client";

import { useEffect, useState } from "react";
import { Keyboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["Space"], label: "Play or pause" },
  { keys: ["K"], label: "Play or pause" },
  { keys: ["←"], label: "Back 5 seconds" },
  { keys: ["→"], label: "Forward 5 seconds" },
  { keys: ["J"], label: "Back 10 seconds" },
  { keys: ["L"], label: "Forward 10 seconds" },
  { keys: ["↑"], label: "Volume up" },
  { keys: ["↓"], label: "Volume down" },
  { keys: ["M"], label: "Mute or unmute" },
  { keys: ["F"], label: "Fullscreen" },
  { keys: ["C"], label: "Toggle captions" },
  { keys: ["0", "–", "9"], label: "Jump to a percentage" },
  { keys: ["?"], label: "Show these shortcuts" },
];

export function WatchShortcuts() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "?") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-1.5" aria-label="Keyboard shortcuts">
          <Keyboard className="size-4" />
          <span className="hidden sm:inline">Shortcuts</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            Focus the player, then use these keys to control playback.
          </DialogDescription>
        </DialogHeader>
        <ul className="grid gap-1.5">
          {SHORTCUTS.map((shortcut) => (
            <li
              key={shortcut.label + shortcut.keys.join()}
              className="flex items-center justify-between rounded-md px-1 py-1.5 text-sm"
            >
              <span className="text-muted-foreground">{shortcut.label}</span>
              <span className="flex items-center gap-1">
                {shortcut.keys.map((key) => (
                  <Kbd key={key}>{key}</Kbd>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

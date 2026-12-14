import type { Metadata } from "next";
import { Keyboard } from "lucide-react";
import { Kbd } from "@/components/ui/kbd";

export const metadata: Metadata = {
  title: "Keyboard shortcuts",
  description: "Move around VYORA and control playback without touching the mouse.",
};

type Shortcut = { keys: string[]; label: string };

const GLOBAL: Shortcut[] = [
  { keys: ["/"], label: "Focus the search box" },
  { keys: ["⌘", "K"], label: "Open the command palette" },
  { keys: ["Ctrl", "K"], label: "Open the command palette (Windows/Linux)" },
  { keys: ["?"], label: "Show player shortcuts on the watch page" },
];

const PLAYER: Shortcut[] = [
  { keys: ["Space"], label: "Play or pause" },
  { keys: ["K"], label: "Play or pause" },
  { keys: ["←"], label: "Back 5 seconds" },
  { keys: ["→"], label: "Forward 5 seconds" },
  { keys: ["J"], label: "Back 10 seconds" },
  { keys: ["L"], label: "Forward 10 seconds" },
  { keys: ["↑"], label: "Volume up" },
  { keys: ["↓"], label: "Volume down" },
  { keys: ["M"], label: "Mute or unmute" },
  { keys: ["F"], label: "Toggle fullscreen" },
  { keys: ["C"], label: "Toggle captions" },
  { keys: ["0", "–", "9"], label: "Jump to a percentage of the video" },
];

function ShortcutGroup({ title, items }: { title: string; items: Shortcut[] }) {
  return (
    <section className="rounded-xl border bg-card p-5">
      <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
      <ul className="mt-3 divide-y">
        {items.map((shortcut) => (
          <li
            key={shortcut.label + shortcut.keys.join()}
            className="flex items-center justify-between gap-4 py-2 text-sm"
          >
            <span className="text-muted-foreground">{shortcut.label}</span>
            <span className="flex shrink-0 items-center gap-1">
              {shortcut.keys.map((key, index) => (
                <Kbd key={`${key}-${index}`}>{key}</Kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function ShortcutsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
          <Keyboard className="size-5" />
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Keyboard shortcuts</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Move around VYORA and control playback without touching the mouse.
          </p>
        </div>
      </div>

      <div className="mt-8 grid gap-5">
        <ShortcutGroup title="Anywhere" items={GLOBAL} />
        <ShortcutGroup title="Video player" items={PLAYER} />
      </div>

      <p className="mt-6 text-xs text-muted-foreground">
        Player shortcuts apply once the player has focus. Click the video, then
        press a key.
      </p>
    </main>
  );
}

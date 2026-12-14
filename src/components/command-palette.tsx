"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Bookmark,
  Clapperboard,
  Compass,
  History,
  Home,
  Library,
  ListVideo,
  Moon,
  Rss,
  Search,
  Sun,
  Upload,
  User,
} from "lucide-react";
import { useTheme } from "next-themes";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";

type Suggestion = {
  label: string;
  kind: "video" | "channel";
  handle?: string;
};

const NAV = [
  { href: "/", label: "Home", icon: Home },
  { href: "/trending", label: "Trending", icon: Compass },
  { href: "/shorts", label: "Shorts", icon: Clapperboard },
  { href: "/library", label: "Library", icon: Library },
  { href: "/subscriptions", label: "Subscriptions", icon: Rss },
  { href: "/history", label: "History", icon: History },
  { href: "/saved", label: "Watch later", icon: Bookmark },
  { href: "/playlists", label: "Playlists", icon: ListVideo },
  { href: "/studio", label: "Studio", icon: BarChart3 },
  { href: "/upload", label: "Upload", icon: Upload },
] as const;

export function CommandPalette() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/search/suggest?q=${encodeURIComponent(term)}`,
        );
        if (!response.ok) return;
        const data = (await response.json()) as { suggestions?: Suggestion[] };
        if (!cancelled) setSuggestions(data.suggestions ?? []);
      } catch {
        if (!cancelled) setSuggestions([]);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const go = useCallback(
    (href: string) => {
      setOpen(false);
      setQuery("");
      router.push(href);
    },
    [router],
  );

  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
      title="Command palette"
      description="Search VYORA or jump to a page."
    >
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="Search or type a command…"
      />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>

        {suggestions.length > 0 ? (
          <CommandGroup heading="Search results">
            {suggestions.map((item) => (
              <CommandItem
                key={`${item.kind}-${item.label}`}
                value={`${item.kind}-${item.label}`}
                onSelect={() => {
                  if (item.kind === "channel" && item.handle) {
                    go(`/channel/${item.handle}`);
                  } else {
                    go(`/search?q=${encodeURIComponent(item.label)}`);
                  }
                }}
              >
                <User className="size-4 text-muted-foreground" />
                <span className="truncate">{item.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {query.trim() ? (
          <CommandGroup heading="Search">
            <CommandItem
              value={`search-${query}`}
              onSelect={() => go(`/search?q=${encodeURIComponent(query.trim())}`)}
            >
              <Search className="size-4 text-muted-foreground" />
              Search for “{query.trim()}”
            </CommandItem>
          </CommandGroup>
        ) : null}

        <CommandGroup heading="Go to">
          {NAV.map((item) => (
            <CommandItem
              key={item.href}
              value={item.label}
              onSelect={() => go(item.href)}
            >
              <item.icon className="size-4 text-muted-foreground" />
              {item.label}
            </CommandItem>
          ))}
        </CommandGroup>

        <CommandSeparator />
        <CommandGroup heading="Theme">
          <CommandItem
            value="toggle theme"
            onSelect={() => {
              setTheme(resolvedTheme === "dark" ? "light" : "dark");
            }}
          >
            {resolvedTheme === "dark" ? (
              <Sun className="size-4 text-muted-foreground" />
            ) : (
              <Moon className="size-4 text-muted-foreground" />
            )}
            Switch to {resolvedTheme === "dark" ? "light" : "dark"} mode
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}

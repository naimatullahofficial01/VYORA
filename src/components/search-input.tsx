"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Search, Clock, CornerDownLeft, Hash, User } from "lucide-react";
import { Input } from "@/components/ui/input";

type Suggestion = {
  label: string;
  kind: "video" | "channel";
  handle?: string;
};

const RECENT_KEY = "vyora:recent-searches";
const MAX_RECENT = 6;

function readRecent(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed
          .filter((value): value is string => typeof value === "string")
          .slice(0, MAX_RECENT)
      : [];
  } catch {
    return [];
  }
}

function writeRecent(value: string) {
  try {
    const next = [value, ...readRecent().filter((item) => item !== value)].slice(
      0,
      MAX_RECENT,
    );
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage failures (private mode, quota)
  }
}

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

function SearchField() {
  const router = useRouter();
  const params = useSearchParams();
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [value, setValue] = useState(params.get("q") ?? "");
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    setValue(params.get("q") ?? "");
  }, [params]);

  useEffect(() => {
    setRecent(readRecent());
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (isTypingTarget(event.target)) return;
      event.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const query = value.trim();

  useEffect(() => {
    if (query.length < 2) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/search/suggest?q=${encodeURIComponent(query)}`,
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

  const submit = useCallback(
    (term: string) => {
      const next = term.trim();
      if (next) writeRecent(next);
      setRecent(readRecent());
      setOpen(false);
      setActiveIndex(-1);
      router.push(next ? `/search?q=${encodeURIComponent(next)}` : "/search");
    },
    [router],
  );

  const rows: {
    label: string;
    kind: "video" | "channel" | "recent";
    handle?: string;
  }[] =
    query.length >= 2
      ? suggestions.map((item) => ({
          label: item.label,
          kind: item.kind,
          handle: item.handle,
        }))
      : recent.map((item) => ({ label: item, kind: "recent" as const }));

  const showDropdown = open && rows.length > 0;

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => (index + 1) % Math.max(rows.length, 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => (index <= 0 ? rows.length - 1 : index - 1));
    } else if (event.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const chosen = activeIndex >= 0 ? rows[activeIndex] : undefined;
      if (chosen && chosen.kind === "channel" && chosen.handle) {
        writeRecent(chosen.label);
        setOpen(false);
        router.push(`/channel/${chosen.handle}`);
        return;
      }
      submit(chosen?.label ?? value);
    }
  }

  return (
    <div ref={containerRef} className="relative hidden sm:block">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit(value);
        }}
      >
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={inputRef}
          name="q"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setOpen(true);
            setActiveIndex(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Search videos, channels…"
          aria-label="Search videos"
          aria-expanded={showDropdown}
          aria-controls="search-suggestions"
          role="combobox"
          autoComplete="off"
          className="h-9 w-56 rounded-full border-transparent bg-secondary/70 pl-9 pr-9 transition-colors focus-visible:border-ring focus-visible:bg-background md:w-72"
        />
        <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 select-none rounded border bg-background px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground md:inline-block">
          /
        </kbd>
      </form>

      {showDropdown ? (
        <div
          id="search-suggestions"
          role="listbox"
          className="absolute inset-x-0 top-11 z-50 overflow-hidden rounded-xl border bg-popover p-1 shadow-lg"
        >
          <ul>
            {rows.map((row, index) => {
              const active = index === activeIndex;
              const Icon =
                row.kind === "channel"
                  ? User
                  : row.kind === "recent"
                    ? Clock
                    : Hash;
              return (
                <li key={`${row.kind}-${row.label}-${index}`}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => {
                      if (row.kind === "channel" && row.handle) {
                        writeRecent(row.label);
                        setOpen(false);
                        router.push(`/channel/${row.handle}`);
                        return;
                      }
                      submit(row.label);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors ${
                      active ? "bg-accent" : "hover:bg-accent/60"
                    }`}
                  >
                    <Icon className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{row.label}</span>
                    {active ? (
                      <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function SearchInput() {
  return (
    <Suspense fallback={<div className="hidden h-9 w-56 sm:block" />}>
      <SearchField />
    </Suspense>
  );
}

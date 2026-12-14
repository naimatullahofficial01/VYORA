"use client";

import { useEffect, useState, type ReactNode } from "react";

const STORAGE_KEY = "vyora:theater";
const EVENT = "vyora:theater-toggle";

export function WatchGrid({
  main,
  aside,
}: {
  main: ReactNode;
  aside: ReactNode;
}) {
  const [theater, setTheater] = useState(false);

  useEffect(() => {
    try {
      setTheater(window.localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const onToggle = () => {
      setTheater((value) => {
        const next = !value;
        try {
          window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
        } catch {
          // ignore
        }
        return next;
      });
    };
    window.addEventListener(EVENT, onToggle);
    return () => window.removeEventListener(EVENT, onToggle);
  }, []);

  return (
    <div
      className={`mx-auto w-full transition-[max-width] duration-300 ${
        theater ? "max-w-[1600px]" : "max-w-6xl"
      }`}
    >
      <div
        className={
          theater
            ? "grid gap-8 lg:grid-cols-1"
            : "grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]"
        }
      >
        <div className="min-w-0">{main}</div>
        <aside className="min-w-0">{aside}</aside>
      </div>
    </div>
  );
}

export function TheaterToggle() {
  const [theater, setTheater] = useState(false);

  useEffect(() => {
    try {
      setTheater(window.localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      // ignore
    }
    const onToggle = () => setTheater((v) => !v);
    window.addEventListener(EVENT, onToggle);
    return () => window.removeEventListener(EVENT, onToggle);
  }, []);

  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(EVENT))}
      aria-pressed={theater}
      className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className="size-3.5"
        aria-hidden
      >
        <rect x="2" y="6" width="20" height="12" rx="2" />
      </svg>
      {theater ? "Default view" : "Theater"}
    </button>
  );
}

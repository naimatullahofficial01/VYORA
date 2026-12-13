"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";

function SearchField() {
  const router = useRouter();
  const params = useSearchParams();
  const [value, setValue] = useState(params.get("q") ?? "");

  useEffect(() => {
    setValue(params.get("q") ?? "");
  }, [params]);

  return (
    <form
      className="relative hidden sm:block"
      onSubmit={(event) => {
        event.preventDefault();
        const query = value.trim();
        router.push(query ? `/search?q=${encodeURIComponent(query)}` : "/search");
      }}
    >
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        name="q"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="Search videos, channels…"
        aria-label="Search videos"
        className="h-9 w-56 rounded-full border-transparent bg-secondary/70 pl-9 transition-colors focus-visible:border-ring focus-visible:bg-background md:w-72"
      />
    </form>
  );
}

export function SearchInput() {
  return (
    <Suspense fallback={<div className="hidden h-9 w-56 sm:block" />}>
      <SearchField />
    </Suspense>
  );
}

"use client";

import { useEffect } from "react";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-4 py-24 text-center">
      <div className="mb-8 flex size-24 items-center justify-center rounded-3xl border bg-card shadow-sm">
        <TriangleAlert className="size-10 text-destructive" />
      </div>
      <h1 className="text-balance text-2xl font-bold tracking-tight sm:text-3xl">
        Something went wrong
      </h1>
      <p className="mt-3 max-w-md text-pretty text-muted-foreground">
        An unexpected error interrupted this page. You can try again — if it
        keeps happening, come back in a moment.
      </p>
      {error.digest ? (
        <p className="mt-2 font-mono text-xs text-muted-foreground/70">
          Ref: {error.digest}
        </p>
      ) : null}
      <Button onClick={reset} size="lg" className="mt-8 gap-2">
        <RotateCcw className="size-4" />
        Try again
      </Button>
    </main>
  );
}

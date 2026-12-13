import Link from "next/link";
import { Compass, Home, Search } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-4 py-24 text-center">
      <div className="relative mb-8 flex size-28 items-center justify-center rounded-3xl border bg-card shadow-sm">
        <div className="brand-gradient absolute inset-0 rounded-3xl opacity-10" />
        <Compass className="relative size-12 text-primary" />
      </div>
      <p className="text-sm font-semibold uppercase tracking-widest text-primary">
        404
      </p>
      <h1 className="mt-2 text-balance text-3xl font-bold tracking-tight sm:text-4xl">
        This page wandered off
      </h1>
      <p className="mt-3 max-w-md text-pretty text-muted-foreground">
        The page you&apos;re looking for doesn&apos;t exist, was removed, or the
        link may be broken.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Button asChild size="lg" className="gap-2">
          <Link href="/">
            <Home className="size-4" />
            Back home
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline" className="gap-2">
          <Link href="/search">
            <Search className="size-4" />
            Search videos
          </Link>
        </Button>
      </div>
    </main>
  );
}

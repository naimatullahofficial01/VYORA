import Link from "next/link";
import { Clapperboard, Play } from "lucide-react";

type ShelfShort = {
  id: string;
  title: string;
  thumbnailUrl: string | null;
  channelName: string;
};

export function ShortsShelf({ shorts }: { shorts: ShelfShort[] }) {
  if (shorts.length === 0) return null;

  return (
    <section className="mb-10">
      <div className="flex items-center gap-2">
        <Clapperboard className="size-4 text-primary" />
        <h2 className="text-lg font-semibold tracking-tight">Shorts</h2>
        <Link
          href="/shorts"
          className="ml-auto text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          View all
        </Link>
      </div>
      <div className="-mx-4 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2">
        {shorts.map((short) => (
          <Link
            key={short.id}
            href={`/shorts?v=${short.id}`}
            className="group w-36 shrink-0 snap-start sm:w-40"
          >
            <div className="relative aspect-[9/16] w-full overflow-hidden rounded-xl border bg-muted">
              {short.thumbnailUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={short.thumbnailUrl}
                  alt={short.title}
                  className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              ) : (
                <div className="brand-gradient size-full opacity-80" />
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/0 to-black/0" />
              <span className="absolute left-1/2 top-1/2 flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white opacity-0 backdrop-blur transition-opacity group-hover:opacity-100">
                <Play className="size-4 translate-x-0.5" fill="currentColor" />
              </span>
              <p className="absolute inset-x-0 bottom-0 line-clamp-2 p-2 text-xs font-medium leading-snug text-white">
                {short.title}
              </p>
            </div>
            <p className="mt-1.5 truncate text-xs text-muted-foreground">
              {short.channelName}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}

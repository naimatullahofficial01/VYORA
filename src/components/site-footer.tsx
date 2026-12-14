import Link from "next/link";
import { Rss } from "lucide-react";

const GROUPS = [
  {
    title: "Browse",
    links: [
      { href: "/trending", label: "Trending" },
      { href: "/shorts", label: "Shorts" },
      { href: "/subscriptions", label: "Subscriptions" },
    ],
  },
  {
    title: "Your library",
    links: [
      { href: "/library", label: "Your videos" },
      { href: "/history", label: "History" },
      { href: "/saved", label: "Saved" },
      { href: "/playlists", label: "Playlists" },
    ],
  },
  {
    title: "Create",
    links: [
      { href: "/upload", label: "Upload" },
      { href: "/studio", label: "Studio" },
    ],
  },
  {
    title: "Help",
    links: [{ href: "/shortcuts", label: "Keyboard shortcuts" }],
  },
];

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:flex-row sm:justify-between">
        <div className="max-w-xs">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/vyora-mark.png"
              alt="VYORA"
              width={24}
              height={24}
              className="size-6 rounded-md"
            />
            <span className="brand-text text-base font-bold tracking-tight">
              VYORA
            </span>
          </Link>
          <p className="mt-2 text-sm text-muted-foreground">
            Stream, share and discover videos.
          </p>
          <Link
            href="/feed.xml"
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <Rss className="size-3.5" />
            RSS feed
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
          {GROUPS.map((group) => (
            <div key={group.title}>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {group.title}
              </p>
              <ul className="mt-3 space-y-2">
                {group.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </footer>
  );
}

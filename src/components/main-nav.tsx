"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/trending", label: "Trending" },
  { href: "/shorts", label: "Shorts" },
  { href: "/library", label: "Library" },
  { href: "/subscriptions", label: "Subscriptions" },
  { href: "/history", label: "History" },
  { href: "/saved", label: "Saved" },
] as const;

const SESSION_LINKS = [
  { href: "/playlists", label: "Playlists" },
  { href: "/studio", label: "Studio" },
] as const;

export function MainNav({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  const links = signedIn ? [...LINKS, ...SESSION_LINKS] : LINKS;

  return (
    <nav className="ml-1 hidden items-center gap-0.5 lg:flex">
      {links.map((link) => {
        const active =
          pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 text-sm transition-colors ${
              active
                ? "bg-secondary font-medium text-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}

import Link from "next/link";
import { headers } from "next/headers";
import { History, Library, Menu, Rss, Search, Upload, Bookmark, BarChart3, ListVideo, TrendingUp, Clapperboard } from "lucide-react";
import { UserButton } from "@/components/auth/user/user-button";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NotificationsBell } from "@/components/notifications-bell";
import { SearchInput } from "@/components/search-input";
import { auth } from "@/lib/auth";

export async function SiteHeader() {
  const session = await auth.api.getSession({ headers: await headers() });
  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
        <Link href="/" className="flex shrink-0 items-center gap-2 font-semibold">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/vyora-mark.png"
            alt="VYORA"
            width={28}
            height={28}
            className="size-7 rounded-md"
          />
          <span className="brand-text text-lg font-bold tracking-tight">
            VYORA
          </span>
        </Link>

        <nav className="ml-2 hidden items-center gap-1 sm:flex">
          <Button asChild variant="ghost" size="sm">
            <Link href="/trending">Trending</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/shorts">Shorts</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/library">Library</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/subscriptions">Subscriptions</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/history">History</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/saved">Saved</Link>
          </Button>
          {session ? (
            <Button asChild variant="ghost" size="sm">
              <Link href="/playlists">Playlists</Link>
            </Button>
          ) : null}
          {session ? (
            <Button asChild variant="ghost" size="sm">
              <Link href="/studio">Studio</Link>
            </Button>
          ) : null}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <SearchInput />
          <Button
            asChild
            variant="ghost"
            size="icon"
            className="sm:hidden"
            aria-label="Search"
          >
            <Link href="/search">
              <Search className="size-5" />
            </Link>
          </Button>
          <NotificationsBell signedIn={Boolean(session)} />
          <Button asChild size="sm" className="gap-1.5">
            <Link href="/upload">
              <Upload className="size-4" />
              <span className="hidden sm:inline">Upload</span>
            </Link>
          </Button>
          <UserButton size="icon" align="end" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="sm:hidden"
                aria-label="Menu"
              >
                <Menu className="size-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Browse</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/trending" className="gap-2">
                  <TrendingUp className="size-4" />
                  Trending
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/shorts" className="gap-2">
                  <Clapperboard className="size-4" />
                  Shorts
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/library" className="gap-2">
                  <Library className="size-4" />
                  Library
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/subscriptions" className="gap-2">
                  <Rss className="size-4" />
                  Subscriptions
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/history" className="gap-2">
                  <History className="size-4" />
                  History
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/saved" className="gap-2">
                  <Bookmark className="size-4" />
                  Saved
                </Link>
              </DropdownMenuItem>
              {session ? (
                <DropdownMenuItem asChild>
                  <Link href="/playlists" className="gap-2">
                    <ListVideo className="size-4" />
                    Playlists
                  </Link>
                </DropdownMenuItem>
              ) : null}
              {session ? (
                <DropdownMenuItem asChild>
                  <Link href="/studio" className="gap-2">
                    <BarChart3 className="size-4" />
                    Studio
                  </Link>
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}

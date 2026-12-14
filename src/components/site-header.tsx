import Link from "next/link";
import { headers } from "next/headers";
import { History, Library, Menu, Rss, Upload, Bookmark, BarChart3, ListVideo, TrendingUp, Clapperboard, ShieldCheck } from "lucide-react";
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
import { MainNav } from "@/components/main-nav";
import { SearchInput } from "@/components/search-input";
import { CommandTrigger } from "@/components/command-trigger";
import { ThemeToggle } from "@/components/theme-toggle";
import { auth } from "@/lib/auth";
import { isPlatformAdmin } from "@/lib/platform";

export async function SiteHeader() {
  const session = await auth.api.getSession({ headers: await headers() });
  const isAdmin = isPlatformAdmin(session?.user.email);
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-lg supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 font-semibold transition-opacity hover:opacity-90"
        >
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

        <MainNav signedIn={Boolean(session)} />

        <div className="ml-auto flex items-center gap-2">
          <SearchInput />
          <CommandTrigger />
          <ThemeToggle />
          <NotificationsBell signedIn={Boolean(session)} />
          <Button asChild size="sm" className="hidden gap-1.5 sm:inline-flex">
            <Link href="/upload">
              <Upload className="size-4" />
              Upload
            </Link>
          </Button>
          <UserButton size="icon" align="end" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="lg:hidden"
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
              {isAdmin ? (
                <DropdownMenuItem asChild>
                  <Link href="/admin" className="gap-2">
                    <ShieldCheck className="size-4" />
                    Admin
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

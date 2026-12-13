import Link from "next/link";
import { Upload, Video } from "lucide-react";
import { UserButton } from "@/components/auth/user/user-button";
import { Button } from "@/components/ui/button";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <Video className="size-5 text-rose-600" />
          <span>Streamly</span>
        </Link>

        <nav className="ml-2 hidden items-center gap-1 sm:flex">
          <Button asChild variant="ghost" size="sm">
            <Link href="/library">Library</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/upload">Upload</Link>
          </Button>
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <Button asChild size="sm" className="gap-1.5">
            <Link href="/upload">
              <Upload className="size-4" />
              <span className="hidden sm:inline">Upload</span>
            </Link>
          </Button>
          <UserButton size="icon" align="end" />
        </div>
      </div>
    </header>
  );
}

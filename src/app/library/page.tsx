import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { AlertTriangle, Captions, CheckCircle2, Clock, Pencil, Search, Upload, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Badge } from "@/components/ui/badge";
import { RetryProcessingButton } from "@/components/retry-processing-button";
import { formatDuration } from "@/components/video-card";
import { auth } from "@/lib/auth";
import { getOrCreateChannel } from "@/lib/channels";
import {
  listChannelLibraryVideos,
  type LibrarySort,
  type LibraryStatus,
} from "@/lib/queries";

export const metadata = {
  title: "Library",
};

const STATUSES: { value: LibraryStatus; label: string }[] = [
  { value: "all", label: "All" },
  { value: "ready", label: "Ready" },
  { value: "processing", label: "Processing" },
  { value: "failed", label: "Failed" },
];

const SORTS: { value: LibrarySort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "title", label: "Title A–Z" },
  { value: "views", label: "Most viewed" },
];

function isStatus(value: string | undefined): value is LibraryStatus {
  return value === "all" || value === "ready" || value === "processing" || value === "failed";
}

function isSort(value: string | undefined): value is LibrarySort {
  return value === "newest" || value === "oldest" || value === "title" || value === "views";
}

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; sort?: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/sign-in?redirectTo=/library");
  }

  const { q, status: statusParam, sort: sortParam } = await searchParams;
  const query = (q ?? "").trim();
  const status: LibraryStatus = isStatus(statusParam) ? statusParam : "all";
  const sort: LibrarySort = isSort(sortParam) ? sortParam : "newest";

  const channel = await getOrCreateChannel(session.user.id, session.user.name);
  const rows = await listChannelLibraryVideos(channel.id, {
    status,
    sort,
    query: query || undefined,
  });

  const filtered = status !== "all" || query.length > 0;
  const chipClass = (active: boolean) =>
    `rounded-full px-3 py-1 text-xs font-medium transition-colors ${
      active
        ? "bg-primary text-primary-foreground"
        : "border text-muted-foreground hover:bg-accent hover:text-foreground"
    }`;

  function hrefWith(overrides: {
    status?: LibraryStatus;
    sort?: LibrarySort;
    q?: string;
  }) {
    const params = new URLSearchParams();
    const nextStatus = overrides.status ?? status;
    const nextSort = overrides.sort ?? sort;
    const nextQuery = "q" in overrides ? (overrides.q ?? "") : query;
    if (nextStatus !== "all") params.set("status", nextStatus);
    if (nextSort !== "newest") params.set("sort", nextSort);
    if (nextQuery) params.set("q", nextQuery);
    const search = params.toString();
    return search ? `/library?${search}` : "/library";
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Your videos</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            @{channel.handle}
          </p>
        </div>
        <Button asChild size="sm" className="gap-1.5">
          <Link href="/upload">
            <Upload className="size-4" />
            Upload video
          </Link>
        </Button>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <form action="/library" method="get" className="flex items-center gap-2">
          {status !== "all" ? (
            <input type="hidden" name="status" value={status} />
          ) : null}
          {sort !== "newest" ? (
            <input type="hidden" name="sort" value={sort} />
          ) : null}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              name="q"
              defaultValue={query}
              placeholder="Search your videos"
              className="h-8 w-56 pl-8"
            />
          </div>
          <Button type="submit" variant="outline" size="sm">
            Search
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          {STATUSES.map((option) => (
            <Link
              key={option.value}
              href={hrefWith({ status: option.value })}
              className={chipClass(status === option.value)}
            >
              {option.label}
            </Link>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">Sort</span>
          {SORTS.map((option) => (
            <Link
              key={option.value}
              href={hrefWith({ sort: option.value })}
              className={chipClass(sort === option.value)}
            >
              {option.label}
            </Link>
          ))}
        </div>
      </div>

      {rows.length === 0 && filtered ? (
        <Empty className="mt-8 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Search className="size-6" />
            </EmptyMedia>
            <EmptyTitle>No matching videos</EmptyTitle>
            <EmptyDescription>
              Try a different search term, status filter or sort order.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild size="sm" variant="outline">
              <Link href="/library">Clear filters</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : rows.length === 0 ? (
        <Empty className="mt-8 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Video className="size-6" />
            </EmptyMedia>
            <EmptyTitle>No videos yet</EmptyTitle>
            <EmptyDescription>
              Upload your first video and it will show up here.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild size="sm">
              <Link href="/upload">Upload video</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((video) => (
            <Card
              key={video.id}
              className="overflow-hidden pt-0 transition-shadow hover:shadow-md"
            >
              <Link href={`/watch/${video.id}`} className="block">
                <div className="relative aspect-video w-full overflow-hidden bg-muted">
                  {video.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center text-muted-foreground">
                      <Video className="size-8" />
                    </div>
                  )}
                  {video.durationSeconds ? (
                    <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white">
                      {formatDuration(video.durationSeconds)}
                    </span>
                  ) : null}
                </div>
              </Link>
              <CardContent className="p-4">
                <Link
                  href={`/watch/${video.id}`}
                  className="line-clamp-2 text-sm font-medium hover:underline"
                >
                  {video.title}
                </Link>
                <div className="mt-2 flex items-center gap-2">
                  <StatusBadge status={video.status} />
                  <Badge variant="secondary" className="capitalize">
                    {video.visibility}
                  </Badge>
                </div>
                {video.errorMessage ? (
                  <p className="mt-2 text-xs text-destructive">
                    {video.errorMessage}
                  </p>
                ) : null}
                {video.status === "failed" && video.provider === "local" ? (
                  <div className="mt-2">
                    <RetryProcessingButton videoId={video.id} />
                  </div>
                ) : null}
                <div className="mt-3 flex items-center gap-1">
                  <Button asChild variant="ghost" size="sm" className="-ml-2 gap-1.5">
                    <Link href={`/library/${video.id}/edit`}>
                      <Pencil className="size-4" />
                      Edit
                    </Link>
                  </Button>
                  <Button asChild variant="ghost" size="sm" className="gap-1.5">
                    <Link href={`/library/${video.id}/captions`}>
                      <Captions className="size-4" />
                      Captions
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}

function StatusBadge({ status }: { status: string }) {
  if (status === "ready") {
    return (
      <Badge variant="secondary" className="gap-1">
        <CheckCircle2 className="size-3" />
        Ready
      </Badge>
    );
  }
  if (status === "failed") {
    return (
      <Badge variant="destructive" className="gap-1">
        <AlertTriangle className="size-3" />
        Failed
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="gap-1">
      <Clock className="size-3" />
      {status === "uploading" ? "Uploading" : "Processing"}
    </Badge>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, BellRing, Check, MessageSquare, Reply, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export type NotificationItem = {
  id: string;
  kind: "new_video" | "comment" | "reply" | "comment_like";
  title: string;
  body: string;
  href: string;
  actorName: string | null;
  readAt: string | null;
  createdAt: string;
};

const ICONS = {
  new_video: BellRing,
  comment: MessageSquare,
  reply: Reply,
  comment_like: ThumbsUp,
} as const;

export function NotificationList({ items }: { items: NotificationItem[] }) {
  const router = useRouter();
  const [read, setRead] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(items.map((item) => [item.id, Boolean(item.readAt)])),
  );
  const [marking, setMarking] = useState(false);

  const unread = items.filter((item) => !read[item.id]).length;

  function markOne(id: string) {
    if (read[id]) return;
    setRead((current) => ({ ...current, [id]: true }));
    void fetch("/api/notifications", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => undefined);
  }

  async function markAll() {
    setMarking(true);
    setRead(Object.fromEntries(items.map((item) => [item.id, true])));
    try {
      await fetch("/api/notifications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      router.refresh();
    } catch {
      // The optimistic state already reflects the intent; a refresh will correct it.
    } finally {
      setMarking(false);
    }
  }

  if (items.length === 0) {
    return (
      <Empty className="mt-8 border border-dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Bell className="size-6" />
          </EmptyMedia>
          <EmptyTitle>No notifications</EmptyTitle>
          <EmptyDescription>
            New videos, comments, replies and likes from channels you follow will appear here.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="mt-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {unread > 0 ? `${unread} unread` : "You're all caught up"}
        </p>
        {unread > 0 ? (
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={marking}
            onClick={() => void markAll()}
          >
            <Check className="size-4" />
            Mark all read
          </Button>
        ) : null}
      </div>

      <ul className="mt-4 divide-y rounded-xl border">
        {items.map((item) => {
          const Icon = ICONS[item.kind] ?? Bell;
          const isUnread = !read[item.id];
          return (
            <li key={item.id}>
              <Link
                href={item.href}
                onClick={() => markOne(item.id)}
                className={`flex items-start gap-3 p-4 transition-colors hover:bg-accent ${
                  isUnread ? "bg-primary/5" : ""
                }`}
              >
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{item.title}</span>
                    {isUnread ? (
                      <span className="size-2 shrink-0 rounded-full bg-brand-cyan" aria-label="Unread" />
                    ) : null}
                  </span>
                  {item.body ? (
                    <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">
                      {item.body}
                    </span>
                  ) : null}
                  <span className="mt-1 block text-[11px] text-muted-foreground">
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

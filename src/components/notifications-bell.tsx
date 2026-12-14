"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";

type NotificationDto = {
  id: string;
  kind: "new_video" | "comment" | "reply" | "comment_like";
  title: string;
  body: string;
  href: string;
  actorName: string | null;
  readAt: string | null;
  createdAt: string;
};

export function NotificationsBell({ signedIn }: { signedIn: boolean }) {
  const [items, setItems] = useState<NotificationDto[] | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    if (!signedIn) return;
    setLoading(true);
    try {
      const response = await fetch("/api/notifications");
      if (!response.ok) return;
      const payload = await response.json();
      setItems(payload.notifications ?? []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  if (!signedIn) return null;

  const unread = (items ?? []).filter((item) => !item.readAt).length;

  async function markRead(id: string) {
    setItems((current) =>
      (current ?? []).map((item) =>
        item.id === id && !item.readAt
          ? { ...item, readAt: new Date().toISOString() }
          : item,
      ),
    );
    await fetch("/api/notifications", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => undefined);
  }

  async function markAllRead() {
    setItems((current) =>
      (current ?? []).map((item) => ({
        ...item,
        readAt: item.readAt ?? new Date().toISOString(),
      })),
    );
    await fetch("/api/notifications", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ all: true }),
    }).catch(() => undefined);
  }

  return (
    <DropdownMenu onOpenChange={(open) => open && void load()}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
          <Bell className="size-5" />
          {unread > 0 ? (
            <span className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-brand-cyan text-[10px] font-semibold text-black">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between px-3 py-2">
          <DropdownMenuLabel className="p-0">Notifications</DropdownMenuLabel>
          {unread > 0 ? (
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              onClick={markAllRead}
            >
              <Check className="size-3" />
              Mark all read
            </button>
          ) : null}
        </div>
        <DropdownMenuSeparator className="my-0" />
        <ScrollArea className="max-h-80">
          {items === null || loading ? (
            <div className="flex justify-center py-6">
              <Spinner />
            </div>
          ) : items.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              You have no notifications.
            </p>
          ) : (
            items.map((item) => (
              <DropdownMenuItem key={item.id} asChild className="items-start">
                <Link
                  href={item.href}
                  className="flex flex-col gap-0.5"
                  onClick={() => markRead(item.id)}
                >
                  <span className="flex items-center gap-2 text-sm font-medium">
                    {item.title}
                    {!item.readAt ? (
                      <span className="size-1.5 shrink-0 rounded-full bg-brand-cyan" />
                    ) : null}
                  </span>
                  {item.body ? (
                    <span className="line-clamp-2 text-xs text-muted-foreground">
                      {item.body}
                    </span>
                  ) : null}
                </Link>
              </DropdownMenuItem>
            ))
          )}
        </ScrollArea>
        <DropdownMenuSeparator className="my-0" />
        <DropdownMenuItem asChild>
          <Link
            href="/notifications"
            className="justify-center text-xs font-medium"
          >
            View all notifications
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link
            href="/settings/notifications"
            className="justify-center text-xs text-muted-foreground"
          >
            Notification settings
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

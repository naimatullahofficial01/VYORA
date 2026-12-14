import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { NotificationList } from "@/components/notification-list";
import { auth } from "@/lib/auth";
import { countUnreadNotifications, listNotifications } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Notifications",
};

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/sign-in?redirectTo=/notifications");
  }

  const { filter } = await searchParams;
  const unreadOnly = filter === "unread";

  const [items, unreadCount] = await Promise.all([
    listNotifications(session.user.id, { unreadOnly, limit: 100 }),
    countUnreadNotifications(session.user.id),
  ]);

  const tabs = [
    { value: "all", label: "All", href: "/notifications" },
    { value: "unread", label: "Unread", href: "/notifications?filter=unread" },
  ];
  const active = unreadOnly ? "unread" : "all";

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {unreadCount > 0
              ? `${unreadCount} unread notification${unreadCount === 1 ? "" : "s"}.`
              : "You're all caught up."}
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-full border p-1">
          {tabs.map((tab) => (
            <Link
              key={tab.value}
              href={tab.href}
              aria-current={active === tab.value ? "page" : undefined}
              className={`rounded-full px-3 py-1 text-sm transition-colors ${
                active === tab.value
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              {tab.label}
            </Link>
          ))}
        </div>
      </div>

      <NotificationList
        items={items.map((item) => ({
          id: item.id,
          kind: item.kind,
          title: item.title,
          body: item.body,
          href: item.href,
          actorName: item.actorName,
          readAt: item.readAt ? item.readAt.toISOString() : null,
          createdAt: item.createdAt.toISOString(),
        }))}
      />
    </main>
  );
}

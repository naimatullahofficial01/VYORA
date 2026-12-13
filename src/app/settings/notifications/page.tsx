import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { NotificationSettingsForm } from "@/components/notification-settings-form";
import { auth } from "@/lib/auth";
import { getNotificationPreferences } from "@/lib/notification-preferences";

export const metadata: Metadata = {
  title: "Notification settings",
};

export default async function NotificationSettingsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/sign-in?redirectTo=/settings/notifications");
  }

  const preferences = await getNotificationPreferences(session.user.id);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">
        Notification settings
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Choose what shows up in your notification bell.
      </p>
      <div className="mt-8">
        <NotificationSettingsForm initial={preferences} />
      </div>
    </main>
  );
}

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { ChannelSettingsForm } from "@/components/channel-settings-form";
import { auth } from "@/lib/auth";
import { getOrCreateChannel } from "@/lib/channels";

export const metadata = {
  title: "Channel settings",
};

export default async function ChannelSettingsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/sign-in?redirectTo=/settings/channel");
  }

  const channel = await getOrCreateChannel(session.user.id, session.user.name);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Channel settings</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        How your channel appears across the platform.
      </p>
      <div className="mt-8">
        <ChannelSettingsForm
          channel={{
            id: channel.id,
            name: channel.name,
            handle: channel.handle,
            description: channel.description,
            commentHold: channel.commentHold,
          }}
        />
      </div>
    </main>
  );
}

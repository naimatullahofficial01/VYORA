"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function SubscribeButton({
  channelId,
  initialSubscribed,
  signedIn,
}: {
  channelId: string;
  initialSubscribed: boolean;
  signedIn: boolean;
}) {
  const router = useRouter();
  const [subscribed, setSubscribed] = useState(initialSubscribed);

  async function toggle() {
    if (!signedIn) {
      router.push("/auth/sign-in?redirectTo=/");
      return;
    }

    const next = !subscribed;
    setSubscribed(next);
    try {
      const response = await fetch("/api/subscriptions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ channelId, subscribe: next }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setSubscribed(!next);
        toast.error(payload.error ?? "Could not update subscription.");
        return;
      }
      toast.success(next ? "Subscribed" : "Unsubscribed");
    } catch {
      setSubscribed(!next);
      toast.error("Could not reach the server.");
    }
  }

  return (
    <Button
      type="button"
      size="sm"
      variant={subscribed ? "secondary" : "default"}
      onClick={toggle}
      className="rounded-full"
    >
      {subscribed ? "Subscribed" : "Subscribe"}
    </Button>
  );
}

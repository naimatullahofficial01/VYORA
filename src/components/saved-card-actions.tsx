"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SavedCardActions({
  videoId,
  title,
  canMoveUp,
  canMoveDown,
}: {
  videoId: string;
  title: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function send(body: Record<string, unknown>, message: string) {
    setBusy(true);
    try {
      const response = await fetch("/api/saved", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ videoId, ...body }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not update Watch later.");
      }
      if (message) toast.success(message);
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not update Watch later.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-0.5">
      <Button
        variant="ghost"
        size="icon"
        className="size-7 text-muted-foreground hover:text-foreground"
        aria-label={`Move ${title} up`}
        title="Move up"
        disabled={busy || !canMoveUp}
        onClick={() => void send({ direction: "up" }, "")}
      >
        <ArrowUp className="size-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-7 text-muted-foreground hover:text-foreground"
        aria-label={`Move ${title} down`}
        title="Move down"
        disabled={busy || !canMoveDown}
        onClick={() => void send({ direction: "down" }, "")}
      >
        <ArrowDown className="size-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-7 text-muted-foreground hover:text-destructive"
        aria-label={`Remove ${title} from Watch later`}
        title="Remove from Watch later"
        disabled={busy}
        onClick={() => void send({ save: false }, "Removed from Watch later")}
      >
        <X className="size-4" />
      </Button>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RetryProcessingButton({ videoId }: { videoId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function retry() {
    setBusy(true);
    try {
      const response = await fetch(`/api/videos/${videoId}/process`, {
        method: "POST",
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not restart processing.");
      }
      toast.success("Processing restarted");
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not restart processing.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={retry}
      disabled={busy}
      className="gap-1.5"
    >
      <RotateCcw className="size-4" />
      {busy ? "Retrying…" : "Retry processing"}
    </Button>
  );
}

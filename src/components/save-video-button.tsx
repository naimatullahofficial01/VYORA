"use client";

import { useState } from "react";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function SaveVideoButton({
  videoId,
  initialSaved,
  signedIn,
}: {
  videoId: string;
  initialSaved: boolean;
  signedIn: boolean;
}) {
  const [saved, setSaved] = useState(initialSaved);
  const [pending, setPending] = useState(false);

  async function toggle() {
    if (!signedIn) {
      toast.error("Sign in to save videos to Watch later.");
      return;
    }
    if (pending) return;

    const next = !saved;
    setSaved(next);
    setPending(true);
    try {
      const response = await fetch("/api/saved", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ videoId, save: next }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setSaved(!next);
        toast.error(payload.error ?? "Could not update your saved videos.");
        return;
      }
      toast.success(next ? "Saved to Watch later" : "Removed from Watch later");
    } catch {
      setSaved(!next);
      toast.error("Could not reach the server.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      onClick={toggle}
      disabled={pending}
      aria-pressed={saved}
      className="gap-1.5 rounded-full"
    >
      {saved ? (
        <BookmarkCheck className="size-4" />
      ) : (
        <Bookmark className="size-4" />
      )}
      {saved ? "Saved" : "Save"}
    </Button>
  );
}

"use client";

import { useState } from "react";
import { Code2, Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function EmbedButton({ videoId, title }: { videoId: string; title: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    const src = `${window.location.origin}/embed/${videoId}`;
    const snippet = `<iframe src="${src}" title="${title.replace(/"/g, "&quot;")}" width="560" height="315" frameborder="0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      toast.success("Embed code copied");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy the embed code.");
    }
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      onClick={copy}
      className="gap-1.5 rounded-full"
    >
      {copied ? <Check className="size-4" /> : <Code2 className="size-4" />}
      Embed
    </Button>
  );
}

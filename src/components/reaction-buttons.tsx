"use client";

import { useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type Reaction = "like" | "dislike" | null;

export function ReactionButtons({
  videoId,
  initialReaction,
  initialLikes,
  initialDislikes,
  signedIn,
}: {
  videoId: string;
  initialReaction: Reaction;
  initialLikes: number;
  initialDislikes: number;
  signedIn: boolean;
}) {
  const [reaction, setReaction] = useState<Reaction>(initialReaction);
  const [likes, setLikes] = useState(initialLikes);
  const [dislikes, setDislikes] = useState(initialDislikes);

  async function react(kind: "like" | "dislike") {
    if (!signedIn) {
      toast.error("Sign in to react to videos.");
      return;
    }

    const previous = { reaction, likes, dislikes };
    const next = reaction === kind ? null : kind;

    setReaction(next);
    setLikes((value) => value + (next === "like" ? 1 : 0) - (previous.reaction === "like" ? 1 : 0));
    setDislikes(
      (value) => value + (next === "dislike" ? 1 : 0) - (previous.reaction === "dislike" ? 1 : 0),
    );

    try {
      const response = await fetch(`/api/videos/${videoId}/reactions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind }),
      });
      if (!response.ok) {
        const payload = await response.json();
        throw new Error(payload.error ?? "Could not save your reaction.");
      }
    } catch (error) {
      setReaction(previous.reaction);
      setLikes(previous.likes);
      setDislikes(previous.dislikes);
      toast.error(error instanceof Error ? error.message : "Something went wrong.");
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => react("like")}
        aria-pressed={reaction === "like"}
        className="gap-1.5 rounded-full"
      >
        <ThumbsUp className="size-4" />
        {likes > 0 ? likes : "Like"}
      </Button>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => react("dislike")}
        aria-pressed={reaction === "dislike"}
        className="gap-1.5 rounded-full"
      >
        <ThumbsDown className="size-4" />
        {dislikes > 0 ? dislikes : "Dislike"}
      </Button>
    </div>
  );
}

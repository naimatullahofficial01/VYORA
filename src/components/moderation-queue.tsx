"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { Check, Flag, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export type ModerationComment = {
  id: string;
  body: string;
  status: "published" | "held" | "removed";
  reportedCount: number;
  createdAt: string;
  videoId: string;
  videoTitle: string;
  authorName: string;
};

export function ModerationQueue({
  initialComments,
}: {
  initialComments: ModerationComment[];
}) {
  const router = useRouter();
  const [comments, setComments] = useState(initialComments);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function act(comment: ModerationComment, action: "approve" | "remove") {
    setBusyId(comment.id);
    try {
      const response = await fetch(`/api/comments/${comment.id}`, {
        method: action === "remove" ? "DELETE" : "PATCH",
        headers: { "content-type": "application/json" },
        body: action === "approve" ? JSON.stringify({ status: "published" }) : undefined,
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error ?? "Could not update the comment.");
      }
      setComments((current) => current.filter((row) => row.id !== comment.id));
      toast.success(action === "approve" ? "Comment approved" : "Comment removed");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusyId(null);
    }
  }

  if (comments.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
          <ShieldAlert className="size-6 text-muted-foreground" />
          <p className="text-sm font-medium">Nothing to review</p>
          <p className="text-sm text-muted-foreground">
            Held and reported comments will appear here.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-3">
      {comments.map((comment) => (
        <Card key={comment.id}>
          <CardContent className="p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{comment.authorName}</span>
              <span className="text-xs text-muted-foreground">
                {formatDistanceToNow(new Date(comment.createdAt), { addSuffix: true })}
              </span>
              {comment.status === "held" ? (
                <Badge variant="secondary">Held</Badge>
              ) : null}
              {comment.reportedCount > 0 ? (
                <Badge variant="destructive" className="gap-1">
                  <Flag className="size-3" />
                  {comment.reportedCount} report{comment.reportedCount === 1 ? "" : "s"}
                </Badge>
              ) : null}
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm">{comment.body}</p>
            <p className="mt-2 text-xs text-muted-foreground">
              on{" "}
              <Link href={`/watch/${comment.videoId}`} className="hover:underline">
                {comment.videoTitle}
              </Link>
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {comment.status !== "published" ? (
                <Button
                  size="sm"
                  className="gap-1.5"
                  disabled={busyId === comment.id}
                  onClick={() => act(comment, "approve")}
                >
                  <Check className="size-4" />
                  Approve
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 text-destructive"
                disabled={busyId === comment.id}
                onClick={() => act(comment, "remove")}
              >
                <Trash2 className="size-4" />
                Remove
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

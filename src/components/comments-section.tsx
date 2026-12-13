"use client";

import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { Loader2, MessageSquare, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

export type CommentDto = {
  id: string;
  videoId: string;
  parentId: string | null;
  body: string;
  createdAt: string;
  updatedAt: string;
  author: {
    id: string;
    name: string;
    image: string | null;
  };
};

export function CommentsSection({
  videoId,
  initialComments,
  signedIn,
  signedInUserId,
}: {
  videoId: string;
  initialComments: CommentDto[];
  signedIn: boolean;
  signedInUserId: string | null;
}) {
  const [comments, setComments] = useState(initialComments);
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<CommentDto | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const roots = comments.filter((comment) => !comment.parentId);
  const repliesOf = (id: string) =>
    comments.filter((comment) => comment.parentId === id);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!signedIn) {
      toast.error("Sign in to join the conversation.");
      return;
    }

    const text = body.trim();
    if (!text) return;

    setSubmitting(true);
    try {
      const response = await fetch(`/api/videos/${videoId}/comments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: text, parentId: replyTo?.id }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not post your comment.");
      }
      setComments((current) => [...current, payload.comment]);
      setBody("");
      setReplyTo(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  async function remove(comment: CommentDto) {
    const previous = comments;
    setComments((current) => current.filter((item) => item.id !== comment.id));
    try {
      const response = await fetch(`/api/comments/${comment.id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        throw new Error("Could not delete the comment.");
      }
    } catch (error) {
      setComments(previous);
      toast.error(error instanceof Error ? error.message : "Something went wrong.");
    }
  }

  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold tracking-tight">
        {comments.length === 0 ? "Comments" : `${comments.length} comment${comments.length === 1 ? "" : "s"}`}
      </h2>

      <form onSubmit={submit} className="mt-4">
        <Textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder={signedIn ? "Add a comment…" : "Sign in to comment"}
          disabled={!signedIn}
          rows={3}
        />
        <div className="mt-2 flex items-center gap-2">
          {replyTo ? (
            <span className="text-xs text-muted-foreground">
              Replying to {replyTo.author.name}
              <button
                type="button"
                className="ml-2 underline"
                onClick={() => setReplyTo(null)}
              >
                Cancel
              </button>
            </span>
          ) : null}
          <Button
            type="submit"
            size="sm"
            disabled={submitting || !body.trim() || !signedIn}
            className="ml-auto gap-1.5"
          >
            {submitting ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            Comment
          </Button>
        </div>
      </form>

      {comments.length === 0 ? (
        <Empty className="mt-6 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <MessageSquare className="size-6" />
            </EmptyMedia>
            <EmptyTitle>No comments yet</EmptyTitle>
            <EmptyDescription>Be the first to share what you think.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="mt-6 space-y-5">
          {roots.map((comment) => (
            <li key={comment.id}>
              <CommentItem
                comment={comment}
                signedInUserId={signedInUserId}
                onReply={setReplyTo}
                onDelete={remove}
              />
              {repliesOf(comment.id).length > 0 ? (
                <ul className="mt-4 space-y-4 border-l pl-4">
                  {repliesOf(comment.id).map((reply) => (
                    <li key={reply.id}>
                      <CommentItem
                        comment={reply}
                        signedInUserId={signedInUserId}
                        onReply={setReplyTo}
                        onDelete={remove}
                      />
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CommentItem({
  comment,
  signedInUserId,
  onReply,
  onDelete,
}: {
  comment: CommentDto;
  signedInUserId: string | null;
  onReply: (comment: CommentDto) => void;
  onDelete: (comment: CommentDto) => void;
}) {
  return (
    <div className="flex gap-3">
      <Avatar className="size-8">
        {comment.author.image ? (
          <AvatarImage src={comment.author.image} alt={comment.author.name} />
        ) : null}
        <AvatarFallback>{comment.author.name.slice(0, 1).toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{comment.author.name}</span>
          <span className="text-xs text-muted-foreground">
            {formatDistanceToNow(new Date(comment.createdAt), { addSuffix: true })}
          </span>
        </div>
        <p className="mt-1 whitespace-pre-wrap text-sm">{comment.body}</p>
        <div className="mt-1 flex items-center gap-3">
          <button
            type="button"
            className="text-xs text-muted-foreground hover:text-foreground"
            onClick={() => onReply(comment)}
          >
            Reply
          </button>
          {signedInUserId === comment.author.id ? (
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive"
              onClick={() => onDelete(comment)}
            >
              <Trash2 className="size-3" />
              Delete
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

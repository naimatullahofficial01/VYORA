"use client";

import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { Flag, Loader2, MessageSquare, Send, ThumbsUp, Trash2 } from "lucide-react";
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
  status?: "published" | "held" | "removed";
  reportedCount?: number;
  likeCount?: number;
  viewerLiked?: boolean;
  createdAt: string;
  updatedAt: string;
  author: {
    id: string;
    name: string;
    image: string | null;
  };
};

export type CommentSort = "newest" | "oldest" | "top";

export function CommentsSection({
  videoId,
  initialComments,
  initialTotal,
  initialHasMore,
  initialSort = "newest",
  signedIn,
  signedInUserId,
}: {
  videoId: string;
  initialComments: CommentDto[];
  initialTotal?: number;
  initialHasMore?: boolean;
  initialSort?: CommentSort;
  signedIn: boolean;
  signedInUserId: string | null;
}) {
  const [comments, setComments] = useState(initialComments);
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<CommentDto | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [total, setTotal] = useState(initialTotal ?? initialComments.length);
  const [hasMore, setHasMore] = useState(initialHasMore ?? false);
  const [nextOffset, setNextOffset] = useState(
    initialComments.filter((comment) => !comment.parentId).length,
  );
  const [sort, setSort] = useState<CommentSort>(initialSort);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reloading, setReloading] = useState(false);

  const roots = comments.filter((comment) => !comment.parentId);
  const repliesOf = (id: string) =>
    comments.filter((comment) => comment.parentId === id);

  async function fetchPage(offset: number, sortValue: CommentSort) {
    const response = await fetch(
      `/api/videos/${videoId}/comments?sort=${sortValue}&offset=${offset}`,
    );
    if (!response.ok) {
      throw new Error("Could not load comments.");
    }
    return (await response.json()) as {
      comments: CommentDto[];
      total: number;
      hasMore: boolean;
      nextOffset: number;
    };
  }

  async function loadMore() {
    setLoadingMore(true);
    try {
      const page = await fetchPage(nextOffset, sort);
      setComments((current) => [...current, ...page.comments]);
      setTotal(page.total);
      setHasMore(page.hasMore);
      setNextOffset(page.nextOffset);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load comments.");
    } finally {
      setLoadingMore(false);
    }
  }

  async function changeSort(nextSort: CommentSort) {
    if (nextSort === sort) return;
    setReloading(true);
    try {
      const page = await fetchPage(0, nextSort);
      setComments(page.comments);
      setTotal(page.total);
      setHasMore(page.hasMore);
      setNextOffset(page.nextOffset);
      setSort(nextSort);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load comments.");
    } finally {
      setReloading(false);
    }
  }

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
      if (!payload.comment.parentId) setTotal((current) => current + 1);
      setBody("");
      setReplyTo(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  async function report(comment: CommentDto) {
    try {
      const response = await fetch(`/api/comments/${comment.id}/report`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason: "" }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not report the comment.");
      }
      toast.success("Reported. Thanks for flagging this.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong.");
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

  async function toggleLike(comment: CommentDto) {
    if (!signedIn) {
      toast.error("Sign in to like comments.");
      return;
    }
    const wasLiked = Boolean(comment.viewerLiked);
    setComments((current) =>
      current.map((item) =>
        item.id === comment.id
          ? {
              ...item,
              viewerLiked: !wasLiked,
              likeCount: Math.max(0, (item.likeCount ?? 0) + (wasLiked ? -1 : 1)),
            }
          : item,
      ),
    );
    try {
      const response = await fetch(`/api/comments/${comment.id}/like`, {
        method: wasLiked ? "DELETE" : "POST",
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        likeCount?: number;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not update your like.");
      }
      if (typeof payload.likeCount === "number") {
        setComments((current) =>
          current.map((item) =>
            item.id === comment.id ? { ...item, likeCount: payload.likeCount } : item,
          ),
        );
      }
    } catch (error) {
      setComments((current) =>
        current.map((item) =>
          item.id === comment.id
            ? {
                ...item,
                viewerLiked: wasLiked,
                likeCount: Math.max(0, (item.likeCount ?? 0) + (wasLiked ? 1 : -1)),
              }
            : item,
        ),
      );
      toast.error(error instanceof Error ? error.message : "Something went wrong.");
    }
  }

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">
          {total === 0 ? "Comments" : `${total} comment${total === 1 ? "" : "s"}`}
        </h2>
        <div className="flex items-center gap-1 rounded-md border p-0.5">
          <Button
            type="button"
            variant={sort === "top" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => void changeSort("top")}
            disabled={reloading}
          >
            Top
          </Button>
          <Button
            type="button"
            variant={sort === "newest" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => void changeSort("newest")}
            disabled={reloading}
          >
            Newest
          </Button>
          <Button
            type="button"
            variant={sort === "oldest" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => void changeSort("oldest")}
            disabled={reloading}
          >
            Oldest
          </Button>
        </div>
      </div>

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
                signedIn={signedIn}
                signedInUserId={signedInUserId}
                onReply={setReplyTo}
                onDelete={remove}
                onReport={report}
                onLike={toggleLike}
              />
              {repliesOf(comment.id).length > 0 ? (
                <ul className="mt-4 space-y-4 border-l pl-4">
                  {repliesOf(comment.id).map((reply) => (
                    <li key={reply.id}>
                      <CommentItem
                        comment={reply}
                        signedIn={signedIn}
                        signedInUserId={signedInUserId}
                        onReply={setReplyTo}
                        onDelete={remove}
                        onReport={report}
                        onLike={toggleLike}
                      />
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {hasMore ? (
        <div className="mt-6 flex justify-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadMore()}
            disabled={loadingMore}
          >
            {loadingMore ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Loading…
              </>
            ) : (
              `Load more comments`
            )}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function CommentItem({
  comment,
  signedIn,
  signedInUserId,
  onReply,
  onDelete,
  onReport,
  onLike,
}: {
  comment: CommentDto;
  signedIn: boolean;
  signedInUserId: string | null;
  onReply: (comment: CommentDto) => void;
  onDelete: (comment: CommentDto) => void;
  onReport: (comment: CommentDto) => void;
  onLike: (comment: CommentDto) => void;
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
          {comment.status === "held" ? (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
              Awaiting review
            </span>
          ) : null}
        </div>
        <p className="mt-1 whitespace-pre-wrap text-sm">{comment.body}</p>
        <div className="mt-1 flex items-center gap-3">
          <button
            type="button"
            className={
              comment.viewerLiked
                ? "inline-flex items-center gap-1 text-xs font-medium text-primary"
                : "inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            }
            onClick={() => onLike(comment)}
            aria-pressed={Boolean(comment.viewerLiked)}
          >
            <ThumbsUp
              className="size-3"
              fill={comment.viewerLiked ? "currentColor" : "none"}
            />
            {comment.likeCount && comment.likeCount > 0 ? comment.likeCount : "Like"}
          </button>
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
          ) : signedIn ? (
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => onReport(comment)}
            >
              <Flag className="size-3" />
              Report
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

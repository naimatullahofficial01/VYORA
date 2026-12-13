"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

type Channel = {
  id: string;
  name: string;
  handle: string;
  description: string;
  commentHold: boolean;
};

export function ChannelSettingsForm({ channel }: { channel: Channel }) {
  const router = useRouter();
  const [name, setName] = useState(channel.name);
  const [handle, setHandle] = useState(channel.handle);
  const [description, setDescription] = useState(channel.description);
  const [commentHold, setCommentHold] = useState(channel.commentHold);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);

    try {
      const response = await fetch("/api/channels/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, handle, description, commentHold }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not save your channel.");
      }
      toast.success("Channel updated");
      router.refresh();
    } catch (saveError) {
      const message =
        saveError instanceof Error ? saveError.message : "Could not save your channel.";
      setError(message);
      toast.error(message);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid max-w-xl gap-6">
      <Field>
        <FieldLabel htmlFor="channel-name">Channel name</FieldLabel>
        <Input
          id="channel-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={80}
          disabled={pending}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor="channel-handle">Handle</FieldLabel>
        <Input
          id="channel-handle"
          value={handle}
          onChange={(event) => setHandle(event.target.value)}
          maxLength={30}
          disabled={pending}
        />
        <FieldDescription>
          Lowercase letters, numbers and hyphens. This is your channel URL.
        </FieldDescription>
      </Field>

      <Field>
        <FieldLabel htmlFor="channel-description">About</FieldLabel>
        <Textarea
          id="channel-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={4}
          maxLength={1000}
          disabled={pending}
        />
      </Field>

      <Field orientation="horizontal">
        <div className="flex-1">
          <FieldLabel htmlFor="channel-comment-hold">Hold comments for review</FieldLabel>
          <FieldDescription>
            New comments stay hidden from viewers until you approve them.
          </FieldDescription>
        </div>
        <Switch
          id="channel-comment-hold"
          checked={commentHold}
          onCheckedChange={setCommentHold}
          disabled={pending}
        />
      </Field>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

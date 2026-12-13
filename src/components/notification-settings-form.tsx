"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import type { NotificationPreferences } from "@/lib/notification-preferences";

const OPTIONS = [
  {
    key: "newVideo",
    label: "New uploads",
    description: "Videos published by channels you subscribe to.",
  },
  {
    key: "comments",
    label: "Comments on your videos",
    description: "When someone comments on a video you own.",
  },
  {
    key: "replies",
    label: "Replies to your comments",
    description: "When someone replies to a comment you wrote.",
  },
] as const;

export function NotificationSettingsForm({
  initial,
}: {
  initial: NotificationPreferences;
}) {
  const [preferences, setPreferences] =
    useState<NotificationPreferences>(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty =
    preferences.newVideo !== initial.newVideo ||
    preferences.comments !== initial.comments ||
    preferences.replies !== initial.replies;

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);

    try {
      const response = await fetch("/api/notifications/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preferences),
      });
      const payload = (await response.json()) as {
        error?: string;
        preferences?: NotificationPreferences;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not save your preferences.");
      }
      if (payload.preferences) setPreferences(payload.preferences);
      toast.success("Notification preferences saved");
    } catch (saveError) {
      const message =
        saveError instanceof Error
          ? saveError.message
          : "Could not save your preferences.";
      setError(message);
      toast.error(message);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid max-w-xl gap-6">
      {OPTIONS.map((option) => (
        <Field key={option.key} orientation="horizontal">
          <div className="flex-1">
            <FieldLabel htmlFor={`notify-${option.key}`}>
              {option.label}
            </FieldLabel>
            <FieldDescription>{option.description}</FieldDescription>
          </div>
          <Switch
            id={`notify-${option.key}`}
            checked={preferences[option.key]}
            onCheckedChange={(checked) =>
              setPreferences((current) => ({
                ...current,
                [option.key]: checked,
              }))
            }
            disabled={pending}
          />
        </Field>
      ))}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div>
        <Button type="submit" disabled={pending || !dirty}>
          {pending ? "Saving…" : "Save preferences"}
        </Button>
      </div>
    </form>
  );
}

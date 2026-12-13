"use client";

import { useEffect } from "react";

const STORAGE_KEY = "vyora:viewer-key";

function readViewerKey() {
  try {
    const existing = window.localStorage.getItem(STORAGE_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `v-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(STORAGE_KEY, generated);
    return generated;
  } catch {
    return null;
  }
}

export function ViewTracker({ videoId }: { videoId: string }) {
  useEffect(() => {
    const viewerKey = readViewerKey();
    if (!viewerKey) return;

    const controller = new AbortController();
    const params = new URLSearchParams(window.location.search);
    void fetch(`/api/videos/${videoId}/view`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        viewerKey,
        referrer: document.referrer || undefined,
        utmSource: params.get("utm_source") ?? undefined,
      }),
      signal: controller.signal,
    }).catch(() => undefined);

    return () => controller.abort();
  }, [videoId]);

  return null;
}

export type Chapter = { startSeconds: number; title: string };

// Matches lines that begin with a timestamp such as "0:00", "1:23" or
// "1:02:03", optionally followed by a title.
const TIMESTAMP_LINE = /^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})(?:\s+(.+?))?\s*$/;

function toSeconds(hours: string | undefined, minutes: string, seconds: string) {
  return (
    (hours ? Number.parseInt(hours, 10) : 0) * 3600 +
    Number.parseInt(minutes, 10) * 60 +
    Number.parseInt(seconds, 10)
  );
}

/**
 * Extract chapters from a video description. A line qualifies when it starts
 * with a timestamp. The list is only treated as chapters when it has at least
 * two entries and begins at 0:00, matching how creators lay out chapters.
 * Timestamps must strictly increase; out-of-order lines are ignored.
 */
export function parseChapters(description: string | null | undefined): Chapter[] {
  if (!description) return [];

  const chapters: Chapter[] = [];
  for (const rawLine of description.split(/\r?\n/)) {
    const line = rawLine.trim();
    const match = TIMESTAMP_LINE.exec(line);
    if (!match) continue;

    const startSeconds = toSeconds(match[1], match[2], match[3]);
    const title = (match[4] ?? "").trim();
    if (chapters.length > 0) {
      const last = chapters[chapters.length - 1];
      if (startSeconds <= last.startSeconds) continue;
    }
    chapters.push({
      startSeconds,
      title: title || `Chapter ${chapters.length + 1}`,
    });
  }

  if (chapters.length < 2 || chapters[0].startSeconds !== 0) return [];
  return chapters;
}

export function formatTimestamp(totalSeconds: number) {
  const total = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  return `${minutes}:${pad(seconds)}`;
}

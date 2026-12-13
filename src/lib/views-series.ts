import type { ViewsPoint } from "@/components/studio-views-chart";

export function fillSeries(
  rows: { day: string; views: number }[],
  days: number,
): ViewsPoint[] {
  const counts = new Map(rows.map((row) => [row.day, row.views]));
  const out: ViewsPoint[] = [];

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date();
    date.setDate(date.getDate() - offset);
    const key = date.toISOString().slice(0, 10);
    out.push({ day: key, views: counts.get(key) ?? 0 });
  }

  return out;
}

export function formatWatchTime(totalSeconds: number) {
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  if (minutes < 60) return `${minutes}m ${totalSeconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

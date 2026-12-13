import {
  TRAFFIC_SOURCE_LABELS,
  type TrafficSource,
} from "@/lib/traffic";

export function TrafficBreakdown({
  rows,
}: {
  rows: { source: string; views: number }[];
}) {
  const total = rows.reduce((sum, row) => sum + row.views, 0);

  if (total === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        No views recorded in this period yet.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {rows.map((row) => {
        const label =
          TRAFFIC_SOURCE_LABELS[row.source as TrafficSource] ?? row.source;
        const percent = Math.round((row.views / total) * 100);
        return (
          <li key={row.source}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate">{label}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {row.views.toLocaleString()} · {percent}%
              </span>
            </div>
            <div
              className="mt-1 h-2 overflow-hidden rounded-full bg-muted"
              role="img"
              aria-label={`${label}: ${percent}% of views`}
            >
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${Math.max(percent, 2)}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function CampaignList({
  rows,
}: {
  rows: { campaign: string | null; views: number }[];
}) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No campaign-tagged views yet. Add a{" "}
        <code className="rounded bg-muted px-1 py-0.5 text-xs">utm_source</code>{" "}
        parameter to the links you share.
      </p>
    );
  }

  return (
    <ul className="divide-y text-sm">
      {rows.map((row) => (
        <li
          key={row.campaign ?? "unknown"}
          className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
        >
          <span className="truncate font-medium">{row.campaign}</span>
          <span className="shrink-0 tabular-nums text-muted-foreground">
            {row.views.toLocaleString()}
          </span>
        </li>
      ))}
    </ul>
  );
}

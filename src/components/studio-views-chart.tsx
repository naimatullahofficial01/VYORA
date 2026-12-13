"use client";

import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

export type ViewsPoint = {
  day: string;
  views: number;
};

const chartConfig = {
  views: {
    label: "Views",
    color: "var(--brand-blue)",
  },
} satisfies ChartConfig;

export function StudioViewsChart({ data }: { data: ViewsPoint[] }) {
  return (
    <ChartContainer config={chartConfig} className="h-64 w-full">
      <AreaChart
        data={data}
        margin={{ left: 0, right: 0, top: 8, bottom: 0 }}
      >
        <defs>
          <linearGradient id="vyora-views-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--brand-blue)" stopOpacity={0.6} />
            <stop offset="95%" stopColor="var(--brand-blue)" stopOpacity={0.05} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis
          dataKey="day"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={24}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={32}
          allowDecimals={false}
        />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Area
          dataKey="views"
          type="monotone"
          stroke="var(--brand-blue)"
          strokeWidth={2}
          fill="url(#vyora-views-fill)"
        />
      </AreaChart>
    </ChartContainer>
  );
}

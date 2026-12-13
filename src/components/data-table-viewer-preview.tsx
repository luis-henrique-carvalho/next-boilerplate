"use client";

import { TrendingUpIcon } from "lucide-react";
import { Area, AreaChart, CartesianGrid, XAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Separator } from "@/components/ui/separator";

export function ViewerTrafficPreview({
  chartConfig,
  chartData,
  trendSummary,
  trendDetails,
}: {
  chartConfig: ChartConfig;
  chartData: Array<{ month: string; desktop: number; mobile: number }>;
  trendSummary: string;
  trendDetails: string;
}) {
  return (
    <>
      <ChartContainer config={chartConfig}>
        <AreaChart
          accessibilityLayer
          data={chartData}
          margin={{ left: 0, right: 10 }}
        >
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="month"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            tickFormatter={(value) => String(value).slice(0, 3)}
            hide
          />
          <ChartTooltip
            cursor={false}
            content={<ChartTooltipContent indicator="dot" />}
          />
          <Area
            dataKey="mobile"
            type="natural"
            fill="var(--color-mobile)"
            fillOpacity={0.6}
            stroke="var(--color-mobile)"
            stackId="a"
          />
          <Area
            dataKey="desktop"
            type="natural"
            fill="var(--color-desktop)"
            fillOpacity={0.4}
            stroke="var(--color-desktop)"
            stackId="a"
          />
        </AreaChart>
      </ChartContainer>
      <Separator />
      <div className="grid gap-2">
        <div className="flex gap-2 leading-none font-medium">
          {trendSummary}{" "}
          <TrendingUpIcon className="size-4" aria-hidden="true" />
        </div>
        <div className="text-muted-foreground">{trendDetails}</div>
      </div>
      <Separator />
    </>
  );
}

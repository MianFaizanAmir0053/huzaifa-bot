"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { compactRs, type Bucket } from "@/analytics/ranges";
import { formatRs } from "@/storefront/types";

const salesConfig = {
  web: { label: "Online store", color: "var(--chart-2)" },
  whatsapp: { label: "WhatsApp", color: "var(--chart-4)" },
} satisfies ChartConfig;

const visitorsConfig = {
  visitors: { label: "Visitors", color: "var(--chart-2)" },
} satisfies ChartConfig;


export function SalesChart({ buckets }: { buckets: Bucket[] }) {
  return (
    <ChartContainer config={salesConfig} className="aspect-auto h-72 w-full">
      <BarChart accessibilityLayer data={buckets} margin={{ left: 4, right: 4, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={(value: string) => value.split(" to ")[0]!} />
        <YAxis tickLine={false} axisLine={false} width={48} tickFormatter={(value: number) => compactRs(value)} />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => (payload?.[0]?.payload as Bucket | undefined)?.label ?? ""}
              formatter={(value, name, item) => (
                <div className="flex w-full items-center justify-between gap-4">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <span className="size-2.5 rounded-[2px]" style={{ background: item.color }} />
                    {salesConfig[name as keyof typeof salesConfig]?.label ?? name}
                  </span>
                  <span className="font-mono font-medium tabular-nums text-foreground">{formatRs(Number(value))}</span>
                </div>
              )}
            />
          }
        />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="whatsapp" stackId="sales" fill="var(--color-whatsapp)" radius={[0, 0, 4, 4]} />
        <Bar dataKey="web" stackId="sales" fill="var(--color-web)" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ChartContainer>
  );
}

export function VisitorsChart({ buckets }: { buckets: Bucket[] }) {
  return (
    <ChartContainer config={visitorsConfig} className="aspect-auto h-56 w-full">
      <BarChart accessibilityLayer data={buckets} margin={{ left: 4, right: 4, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={(value: string) => value.split(" to ")[0]!} />
        <YAxis tickLine={false} axisLine={false} width={36} allowDecimals={false} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent labelFormatter={(_, payload) => (payload?.[0]?.payload as Bucket | undefined)?.label ?? ""} />} />
        <Bar dataKey="visitors" fill="var(--color-visitors)" radius={4} />
      </BarChart>
    </ChartContainer>
  );
}


import type { Metadata } from "next";
import { loadReports } from "@/analytics/queries";
import { parseRange } from "@/analytics/ranges";
import { requireAdmin } from "@/auth/admin";
import type { RawParams } from "@/catalog/admin/product-list";
import { AnalyticsView } from "./analytics-view";

export const metadata: Metadata = { title: "Analytics" };

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  await requireAdmin();
  const range = parseRange(await searchParams);
  return <AnalyticsView range={range} reports={await loadReports(range)} />;
}

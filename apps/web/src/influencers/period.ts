import { parseRange } from "../analytics/ranges";

// The period the admin's influencer numbers cover. Influencers are usually paid by the month, so there are month
// choices besides the rolling 30 days. Months and days are Pakistan time; a period is [from, to).

const KARACHI_MS = 5 * 60 * 60 * 1_000;

export const PERIODS = { "30": "30 days", month: "This month", "last-month": "Last month", all: "All time" } as const;
export type PeriodKey = keyof typeof PERIODS | "custom";

export type InfluencerPeriod = {
  key: PeriodKey;
  from: Date | null;
  to: Date | null;
  label: string;
  // What the date fields show: first and last day, inclusive.
  fromDay: string;
  toDay: string;
};

function monthStart(now: Date, offset: number): Date {
  const local = new Date(now.getTime() + KARACHI_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + offset, 1) - KARACHI_MS);
}

function day(date: Date): string {
  return new Date(date.getTime() + KARACHI_MS).toISOString().slice(0, 10);
}

function monthLabel(start: Date): string {
  return new Date(start.getTime() + KARACHI_MS).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

export function influencerPeriod(params: { period?: string; from?: string; to?: string }, now = new Date()): InfluencerPeriod {
  const rolling = parseRange({ range: "30" }, now);
  if (params.from && params.to) {
    const custom = parseRange({ from: params.from, to: params.to }, now);
    if (custom.key === "custom") return { key: "custom", from: custom.from, to: custom.to, label: custom.label, fromDay: custom.fromDay, toDay: custom.toDay };
  }
  if (params.period === "all") return { key: "all", from: null, to: null, label: "All time", fromDay: rolling.fromDay, toDay: rolling.toDay };
  if (params.period === "month" || params.period === "last-month") {
    const offset = params.period === "month" ? 0 : -1;
    const from = monthStart(now, offset);
    const to = monthStart(now, offset + 1);
    // This month's date fields stop at today.
    const last = to.getTime() > now.getTime() ? now : new Date(to.getTime() - 1);
    return { key: params.period, from, to, label: monthLabel(from), fromDay: day(from), toDay: day(last) };
  }
  return { key: "30", from: rolling.from, to: rolling.to, label: `Last 30 days (${rolling.label})`, fromDay: rolling.fromDay, toDay: rolling.toDay };
}

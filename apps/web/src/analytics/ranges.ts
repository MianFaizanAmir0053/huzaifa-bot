import { karachiDayStart } from "../shop/settings";

// Date ranges for the admin's reports. Days are Pakistan days; a range is [from, to).

const DAY_MS = 24 * 60 * 60 * 1_000;
const KARACHI_MS = 5 * 60 * 60 * 1_000;

export const RANGES = { "7": "7 days", "30": "30 days", "90": "90 days", "365": "12 months" } as const;
export type RangeKey = keyof typeof RANGES;

export type ReportRange = {
  key: RangeKey | "custom";
  from: Date;
  to: Date;
  days: number;
  previous: { from: Date; to: Date };
  // What the date fields show: first and last day, inclusive.
  fromDay: string;
  toDay: string;
  label: string;
};

export function karachiDay(date: Date): string {
  return new Date(date.getTime() + KARACHI_MS).toISOString().slice(0, 10);
}

function parseDay(value: string | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00+05:00`);
  return Number.isNaN(date.getTime()) || karachiDay(date) !== value ? null : date;
}

function dayLabel(date: Date, withYear: boolean): string {
  return new Date(date.getTime() + KARACHI_MS).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
}

export function parseRange(params: { range?: string; from?: string; to?: string }, now = new Date()): ReportRange {
  const today = karachiDayStart(now);
  const build = (key: ReportRange["key"], from: Date, to: Date): ReportRange => {
    const length = to.getTime() - from.getTime();
    const days = Math.round(length / DAY_MS);
    const last = new Date(to.getTime() - DAY_MS);
    const year = karachiDay(from).slice(0, 4) !== karachiDay(now).slice(0, 4);
    return {
      key,
      from,
      to,
      days,
      previous: { from: new Date(from.getTime() - length), to: from },
      fromDay: karachiDay(from),
      toDay: karachiDay(last),
      label: days === 1 ? dayLabel(from, year) : `${dayLabel(from, year)} to ${dayLabel(last, year)}`,
    };
  };

  let first = parseDay(params.from);
  let last = parseDay(params.to);
  if (first && last) {
    if (last < first) [first, last] = [last, first];
    if (last > today) last = today;
    if (first > last) first = last;
    const to = new Date(last.getTime() + DAY_MS);
    // The database reports on at most about two years at once.
    const earliest = new Date(to.getTime() - 731 * DAY_MS);
    return build("custom", first < earliest ? earliest : first, to);
  }
  const key: RangeKey = params.range && params.range in RANGES ? (params.range as RangeKey) : "30";
  const to = new Date(today.getTime() + DAY_MS);
  return build(key, new Date(to.getTime() - Number(key) * DAY_MS), to);
}

export type DailyPoint = { day: string; orders: number; web: number; whatsapp: number; visitors: number };
export type Bucket = DailyPoint & { label: string };

// One column per day up to about two months; beyond that one per week, so columns stay wide enough to read.
export function bucketDays(daily: readonly DailyPoint[]): { unit: "day" | "week"; buckets: Bucket[] } {
  const label = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  if (daily.length <= 62) return { unit: "day", buckets: daily.map((point) => ({ ...point, label: label(point.day) })) };
  const buckets: Bucket[] = [];
  // Whole weeks counted back from the last day, so the newest week is never a stub.
  const offset = daily.length % 7;
  for (let start = offset === 0 ? 0 : offset - 7; start < daily.length; start += 7) {
    const week = daily.slice(Math.max(0, start), start + 7);
    const sum = (key: "orders" | "web" | "whatsapp" | "visitors") => week.reduce((total, point) => total + point[key], 0);
    buckets.push({ day: week[0]!.day, label: week.length === 1 ? label(week[0]!.day) : `${label(week[0]!.day)} to ${label(week.at(-1)!.day)}`, orders: sum("orders"), web: sum("web"), whatsapp: sum("whatsapp"), visitors: sum("visitors") });
  }
  return { unit: "week", buckets };
}

// Percent change against the period before; null when there is nothing to compare with.
export function change(current: number, previous: number): number | null {
  return previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;
}

// Round axis steps: 0, 5k, 10k… never more than five lines.
export function niceScale(max: number): { top: number; ticks: number[] } {
  if (max <= 0) return { top: 1, ticks: [0, 1] };
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, ([1, 2, 2.5, 5, 10].find((factor) => factor * power >= rough) ?? 10) * power);
  const top = Math.ceil(max / step) * step;
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, index) => index * step) };
}

export function compactRs(value: number): string {
  if (value >= 10_000_000) return `${+(value / 10_000_000).toFixed(1)} cr`;
  if (value >= 100_000) return `${+(value / 100_000).toFixed(1)} lac`;
  if (value >= 1_000) return `${+(value / 1_000).toFixed(1)}k`;
  return String(value);
}

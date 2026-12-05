import { z } from "zod";
import { slugify } from "../landing/pages";

// Influencer links: codes, the cookie that remembers who sent a visitor, where a link may lead, and the numbers
// the admin shows. No server or database code here, so the store, the admin and tests can all use it.

export const INFLUENCERS_MIGRATION = "202612050003_influencers.sql";
export const CODE_MIN = 2;
export const CODE_MAX = 30;
const CODE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type Influencer = {
  id: string;
  code: string;
  name: string;
  note: string;
  commissionPercent: number | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type InfluencerStats = {
  visits: number;
  orders: number;
  // Orders placed in the online store, the ones visits can turn into; WhatsApp orders are credited by hand.
  webOrders: number;
  salesPkr: number;
  deliveredOrders: number;
  deliveredSalesPkr: number;
  cancelledOrders: number;
};

export const NO_STATS: InfluencerStats = { visits: 0, orders: 0, webOrders: 0, salesPkr: 0, deliveredOrders: 0, deliveredSalesPkr: 0, cancelledOrders: 0 };

export function isValidCode(code: string): boolean {
  return code.length >= CODE_MIN && code.length <= CODE_MAX && CODE_PATTERN.test(code);
}

// What the owner types or pastes, made into a code: "@Ayesha_Khan.pk" becomes "ayesha-khan-pk".
export function normalizeCode(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// "Ayesha Khan" gives "ayesha-khan"; a name in Urdu script gives "" and the owner types a code instead.
export function codeFromName(name: string): string {
  const code = slugify(name);
  if (code.length <= CODE_MAX) return code;
  const cut = code.slice(0, CODE_MAX);
  const lastDash = cut.lastIndexOf("-");
  return (lastDash >= 10 ? cut.slice(0, lastDash) : cut).replace(/-+$/, "");
}

// ---- The visitor's cookie ----------------------------------------------------------------------------------------

export const REF_COOKIE = "hz_ref";
export const REF_COOKIE_DAYS = 30;
// Clicks from one browser on the same link within this time are one visit.
export const VISIT_WINDOW_MS = 30 * 60 * 1_000;

// Who sent the visitor, and when their last counted visit was (0: not counted yet).
export type RefCookie = { influencerId: string; countedAt: number };

export function parseRefCookie(value: string | null | undefined): RefCookie | null {
  if (!value) return null;
  const [id, at] = value.split(".");
  const influencerId = id?.toLowerCase() ?? "";
  if (!UUID_PATTERN.test(influencerId)) return null;
  const countedAt = Number(at);
  return { influencerId, countedAt: Number.isSafeInteger(countedAt) && countedAt > 0 ? countedAt : 0 };
}

export function refCookieValue(cookie: RefCookie): string {
  return `${cookie.influencerId}.${cookie.countedAt}`;
}

// The same browser coming back through the same link within half an hour is not a new visit.
export function isRepeatVisit(previous: RefCookie | null, influencerId: string, now: number): boolean {
  if (!previous || previous.influencerId !== influencerId || previous.countedAt === 0) return false;
  const since = now - previous.countedAt;
  return since >= 0 && since < VISIT_WINDOW_MS;
}

// Link-preview fetchers (WhatsApp, Instagram, Facebook…), search engines, scripts and prefetches are not people.
const AUTOMATED_AGENT =
  /bot|crawl|spider|slurp|facebookexternalhit|facebot|whatsapp\/|skypeuripreview|embedly|vkshare|preview|lighthouse|headless|python-|curl\/|wget\/|okhttp|go-http-client|java\/|axios|node-fetch|undici/i;

export function isAutomatedVisit(method: string, headers: Headers): { automated: boolean; prefetch: boolean } {
  const prefetch = /prefetch|prerender/i.test(`${headers.get("sec-purpose") ?? ""} ${headers.get("purpose") ?? ""}`);
  const agent = headers.get("user-agent") ?? "";
  return { automated: method !== "GET" || !agent || AUTOMATED_AGENT.test(agent), prefetch };
}

// ---- Where a link may lead ---------------------------------------------------------------------------------------

const BLOCKED_PATHS = /^\/(?:admin|api|login|r|_next)(?:\/|$)/i;

// A page of this store, never another site or the admin. Full links to the store are accepted too.
export function safeDestination(raw: string | null | undefined, origin: string): string {
  const value = (raw ?? "").trim();
  if (!value) return "/";
  let url: URL;
  try {
    url = new URL(value, origin);
  } catch {
    return "/";
  }
  if (url.origin !== new URL(origin).origin || BLOCKED_PATHS.test(url.pathname)) return "/";
  // Another ref would send the visitor straight back here.
  url.searchParams.delete("ref");
  return `${url.pathname}${url.search}${url.hash}`;
}

// The influencer's short link, or a link to one page of the store that credits them.
export function influencerLink(base: string, code: string, path = "/"): string {
  if (!path || path === "/") return `${base}/r/${code}`;
  const [beforeHash, hash = ""] = path.split("#", 2);
  const separator = beforeHash!.includes("?") ? "&" : "?";
  return `${base}${beforeHash}${separator}ref=${code}${hash ? `#${hash}` : ""}`;
}

// ---- Numbers -----------------------------------------------------------------------------------------------------

export function commissionPkr(deliveredSalesPkr: number, percent: number | null): number | null {
  if (percent === null || percent <= 0) return null;
  return Math.round((deliveredSalesPkr * percent) / 100);
}

// Website orders per visit as a percentage, one decimal under 10%; null without visits to compare with.
export function conversionLabel(orders: number, visits: number): string | null {
  if (visits <= 0) return null;
  const value = (orders / visits) * 100;
  return `${value > 0 && value < 10 ? value.toFixed(1) : Math.round(value)}%`;
}

export function percentLabel(percent: number): string {
  return `${Number.isInteger(percent) ? percent : percent.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}%`;
}

// ---- The admin's form --------------------------------------------------------------------------------------------

export type InfluencerInput = { name: string; code: string; note: string; commissionPercent: number | null };

const FormSchema = z.object({
  name: z.string().trim().min(1, "Add their name.").max(80, "Keep the name to 80 characters."),
  note: z.string().trim().max(500, "Keep the note to 500 characters."),
});

export function parseInfluencerForm(formData: FormData): { ok: true; value: InfluencerInput } | { ok: false; error: string } {
  const text = (key: string) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  const fields = FormSchema.safeParse({ name: text("name"), note: text("note") });
  if (!fields.success) return { ok: false, error: fields.error.issues[0]?.message ?? "Check the form." };

  const typed = normalizeCode(text("code"));
  const code = typed || codeFromName(fields.data.name);
  if (!code) return { ok: false, error: "Add a code using English letters and digits, for example ayesha." };
  if (code.length < CODE_MIN) return { ok: false, error: `Make the code at least ${CODE_MIN} characters long.` };
  if (code.length > CODE_MAX) return { ok: false, error: `Keep the code to ${CODE_MAX} characters.` };
  if (!isValidCode(code)) return { ok: false, error: "The code can only have letters, digits and single dashes, like ayesha-khan." };

  const rawPercent = text("commission").trim().replace(/%$/, "").trim();
  let commissionPercent: number | null = null;
  if (rawPercent) {
    const percent = Number(rawPercent);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) return { ok: false, error: "Commission is a percentage between 0 and 100." };
    const rounded = Math.round(percent * 100) / 100;
    commissionPercent = rounded === 0 ? null : rounded;
  }
  return { ok: true, value: { name: fields.data.name, code, note: fields.data.note, commissionPercent } };
}

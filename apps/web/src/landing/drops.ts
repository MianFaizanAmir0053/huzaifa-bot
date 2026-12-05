import { pageState, type LandingPage } from "./pages";

// Drops: a landing page whose products stay hidden from the whole store, and the WhatsApp bot, until it goes live.
// Until then its link shows a countdown where people can leave their WhatsApp number to be told when it opens.

export const DROPS_MIGRATION = "202612050002_drops.sql";
export const DROP_NAME_MAX = 60;

type DropFields = Pick<LandingPage, "isDrop" | "productIds" | "publishedAt">;

// Products waiting for a drop to open: on a drop that is still a draft or scheduled for later. The database also
// refuses orders for them. A product on several drops waits for all of them.
export function unreleasedProductIds(pages: readonly DropFields[], now = Date.now()): Set<string> {
  const ids = new Set<string>();
  for (const page of pages) {
    if (!page.isDrop || pageState(page, now) === "live") continue;
    for (const id of page.productIds) ids.add(id);
  }
  return ids;
}

// A drop scheduled for later: its link shows the countdown to everyone.
export function isUpcomingDrop(page: Pick<LandingPage, "isDrop" | "publishedAt">, now = Date.now()): boolean {
  return page.isDrop && pageState(page, now) === "scheduled";
}

export function countdownParts(ms: number): { days: number; hours: number; minutes: number; seconds: number } {
  const total = Math.max(0, Math.floor(ms / 1000));
  return { days: Math.floor(total / 86_400), hours: Math.floor((total % 86_400) / 3_600), minutes: Math.floor((total % 3_600) / 60), seconds: total % 60 };
}

// A name typed on the countdown page: one line, at most DROP_NAME_MAX characters (not halfway through an emoji).
export function cleanSignupName(raw: unknown): string | null {
  const text = String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text ? Array.from(text).slice(0, DROP_NAME_MAX).join("").trim() : null;
}

// ---- Telling people it's open ------------------------------------------------------------------------------------

export type DropSignup = {
  id: string;
  // Digits with the country code (923001234567), as wa.me wants them.
  phone: string;
  // How the shop writes it: 0300 1234567.
  phoneLabel: string;
  name: string | null;
  createdAt: string;
  messagedAt: string | null;
};

// For the admin's list: the times already worded in Pakistan time on the server, so the page renders the same there
// and in the browser.
export type AdminDropSignup = DropSignup & { createdLabel: string; messagedLabel: string | null };

// The owner can change it before sending; {name} becomes the person's first name, or nothing.
export function defaultDropMessage(title: string, url: string | null): string {
  return `Assalam o Alaikum {name}! ${title} is live now 🎉${url ? `\n${url}` : ""}`;
}

export function fillDropMessage(template: string, name: string | null): string {
  const first = name?.trim().split(/\s+/)[0];
  return template.replace(/[^\S\n]*\{name\}/g, first ? ` ${first}` : "").trim();
}

export function whatsappLink(phone: string, text: string): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

// Spreadsheet apps run a cell that starts with = + - @ as a formula; a leading apostrophe keeps it plain text.
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

// For Excel and Google Sheets: a byte-order mark so Urdu names show correctly, and the number twice: as WhatsApp
// tools want it, and as people read it (its space keeps Excel from showing 9.23E+11).
export function signupsCsv(signups: readonly DropSignup[], formatTime: (iso: string) => string): string {
  const rows = [
    ["Name", "WhatsApp", "Phone", "Signed up (Pakistan time)", "Messaged (Pakistan time)"],
    ...signups.map((signup) => [signup.name ?? "", signup.phone, signup.phoneLabel, formatTime(signup.createdAt), signup.messagedAt ? formatTime(signup.messagedAt) : ""]),
  ];
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

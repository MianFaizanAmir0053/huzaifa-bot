import { moment, timeAgo } from "../lib/time-ago";
import { isQuiet, missedWhileOpen } from "./overview";
import type { PosProblem } from "./problem";

// How the connection with Candela stands, in the words every admin page shows.
// ok: reports come in. off: none do, and that is normal. error: something needs a person.
export type CandelaStatus = {
  tone: "ok" | "off" | "error";
  title: string;
  // "2 min ago" and "1 Jan, 3:48 pm". Null: the shop PC has never reported.
  lastUpdate: { ago: string; at: string } | null;
  // What is wrong, and what to do about it.
  reason?: string;
  steps?: string[];
};

const PROBLEMS: Record<PosProblem["kind"], Required<Pick<CandelaStatus, "title" | "reason" | "steps">>> = {
  key: {
    title: "Candela's key is wrong",
    reason: "The shop PC sends reports, but with another key than the website's, so the website refuses them.",
    steps: ["On the shop PC, open install.cmd again and enter the website's key (POS_SYNC_SECRET in Vercel)."],
  },
  format: {
    title: "Candela's reports can't be read",
    reason: "The shop PC sends reports, but the website doesn't understand them.",
    steps: ["The program on the shop PC may be older than the website. Install the current one there."],
  },
  save: {
    title: "Candela's reports can't be saved",
    reason: "The shop PC sends reports, but the website's database didn't take the last one.",
    steps: ["The shop PC tries again every minute. If this stays for more than 10 minutes, check in Supabase that the database is running."],
  },
  arrivals: {
    title: "New products can't be added",
    reason: "Stock and prices come in from Candela, but adding its new products to the website failed.",
    steps: ["The website tries again with the next report. If this stays, add them by hand on the Candela page, under Missing."],
  },
};

type Known = {
  heardAt: string | null;
  // False: the website has no key of its own, and refuses every report.
  hasKey: boolean;
  problem: PosProblem | null;
  isOpen: (at: Date) => boolean;
  now?: number;
};

export function candelaStatus({ heardAt, hasKey, problem, isOpen, now = Date.now() }: Known): CandelaStatus {
  const lastUpdate = heardAt ? { ago: timeAgo(heardAt, now), at: moment(heardAt, new Date(now)) } : null;
  const quiet = !heardAt || isQuiet(heardAt, now);

  if (heardAt && !hasKey) {
    return {
      tone: "error",
      title: "The website's Candela key is missing",
      lastUpdate,
      reason: "Without its key the website refuses every report from the shop PC.",
      steps: ["Set POS_SYNC_SECRET for the website in Vercel, then redeploy."],
    };
  }
  // A wrong key counts only when no good report comes in: it can also be a stranger's.
  if (problem && (!heardAt || Date.parse(problem.at) > Date.parse(heardAt)) && (problem.kind !== "key" || quiet)) {
    return { tone: "error", lastUpdate, ...PROBLEMS[problem.kind] };
  }
  if (!heardAt) return { tone: "off", title: "Candela not connected yet", lastUpdate };
  if (!quiet) return { tone: "ok", title: "Candela connected", lastUpdate };
  if (!missedWhileOpen(heardAt, isOpen, now)) {
    return { tone: "off", title: "Candela paused", lastUpdate, reason: "The shop is closed, so its PC is probably off. Updates start again when it is on." };
  }
  return {
    tone: "error",
    title: "No updates from Candela",
    lastUpdate,
    reason: "The shop PC has stopped reporting. The website still shows the stock and prices of the last update.",
    steps: [
      "Check that the shop PC is on, signed in to Windows and online. The sync program then starts by itself within 5 minutes.",
      "Still nothing? On that PC press Windows + R, type %LOCALAPPDATA%\\candela-sync\\log.txt and press Enter. The last line says what is wrong.",
    ],
  };
}

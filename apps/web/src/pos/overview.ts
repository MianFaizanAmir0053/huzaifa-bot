import { z } from "zod";

// The shop PC reports at least every 5 minutes, also when nothing changed. Three reports missed: it is off, or something
// is in the way.
const QUIET_AFTER_MS = 15 * 60_000;

export const isQuiet = (heardAt: string, now = Date.now()): boolean => now - new Date(heardAt).getTime() > QUIET_AFTER_MS;

// Quiet for as long while the shop was open: outside its hours the shop PC is off, and nothing is wrong.
export function missedWhileOpen(heardAt: string, isOpen: (at: Date) => boolean, now = Date.now()): boolean {
  // A week back is enough to meet its hours.
  const oldest = Math.max(new Date(heardAt).getTime(), now - 7 * 24 * 60 * 60_000);
  for (let from = now - QUIET_AFTER_MS; from > oldest; from -= QUIET_AFTER_MS) {
    if (isOpen(new Date(from)) && isOpen(new Date(from + QUIET_AFTER_MS))) return true;
  }
  return false;
}

export const POS_LISTS = ["new", "stock", "price"] as const;

// The admin page's address. Anything unreadable in it falls back to the default.
const PosParamsSchema = z.object({
  list: z.enum(POS_LISTS).catch("new"),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export const parsePosParams = (raw: Record<string, string | string[] | undefined>): z.output<typeof PosParamsSchema> => PosParamsSchema.parse({ ...raw });

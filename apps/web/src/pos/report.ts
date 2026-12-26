import { z } from "zod";

// What the program on the shop PC sends: the till's items, all of them or those that changed. The numbers are the till's
// own, never differences, so a report may safely arrive twice. An empty list says it is there and nothing changed.

export const MAX_POS_ITEMS = 500;
// A reading from the future would make every right one after it look old.
const MAX_CLOCK_AHEAD_MS = 5 * 60_000;

// Postgres can't store a null byte, or half an emoji where a name was cut short.
const clean = (value: string, max: number): string => value.replace(/[\p{Cc}\s]+/gu, " ").trim().slice(0, max).toWellFormed();

const text = (max: number) => z.string().nullish().transform((value) => clean(value ?? "", max));
const price = z.number().min(-99_999_999).max(99_999_999).nullish().transform((value) => value ?? null);

const PosItemSchema = z.object({
  // Capitals, like every code in the catalog.
  code: z.string().transform((value) => clean(value, 100).toUpperCase()).pipe(z.string().min(1, "is empty").max(64)),
  name: text(200),
  category: text(80).transform((value) => value || null),
  quantity: z.number().min(-999_999).max(999_999),
  retailPrice: price,
  discountedPrice: price,
});
export type PosItem = z.output<typeof PosItemSchema>;

const PosReportSchema = z.object({
  readAt: z.iso.datetime({ offset: true }),
  items: z.array(z.unknown()).max(MAX_POS_ITEMS),
});

export type PosReport = { readAt: string; items: PosItem[] };
export type RefusedPosItem = { code: string | null; reason: string };
export type ParsedPosReport = { ok: true; report: PosReport; refused: RefusedPosItem[] } | { ok: false; error: string };

const explain = (error: z.ZodError): string => error.issues.map((issue) => [issue.path.join("."), issue.message].filter(Boolean).join(": ")).join("; ");

const codeOf = (item: unknown): string | null =>
  typeof item === "object" && item !== null && "code" in item && typeof item.code === "string" ? clean(item.code, 64) || null : null;

// One odd item is refused by itself: the others still go through.
export function parsePosReport(payload: unknown, now = new Date()): ParsedPosReport {
  const parsed = PosReportSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, error: `Invalid report (${explain(parsed.error)})` };
  const readAt = new Date(parsed.data.readAt);
  if (readAt.getTime() - now.getTime() > MAX_CLOCK_AHEAD_MS) return { ok: false, error: "Invalid report (readAt is in the future: check the shop PC's clock)" };

  const items = new Map<string, PosItem>();
  const refused: RefusedPosItem[] = [];
  for (const raw of parsed.data.items) {
    const item = PosItemSchema.safeParse(raw);
    if (!item.success) refused.push({ code: codeOf(raw), reason: explain(item.error) });
    else if (items.has(item.data.code)) refused.push({ code: item.data.code, reason: "this code is in the report twice" });
    else items.set(item.data.code, item.data);
  }
  return { ok: true, report: { readAt: readAt.toISOString(), items: [...items.values()] }, refused };
}

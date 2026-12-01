import { z } from "zod";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { readLimitedBody } from "@/security/request-body";

export const runtime = "nodejs";

const EventSchema = z.object({
  session: z.uuid(),
  type: z.enum(["visit", "view_product", "add_to_cart", "begin_checkout", "purchase"]),
  productId: z.uuid().nullish(),
});

// One browser session rarely does more than this in an hour; beyond it events are dropped.
const MAX_PER_SESSION_HOUR = 200;
const BOT = /bot|crawl|spider|slurp|preview|lighthouse|headless/i;

// Counts store visits for the admin's analytics. Best effort: it never tells the caller anything.
export async function POST(request: Request): Promise<Response> {
  const done = () => new Response(null, { status: 204 });
  const site = request.headers.get("sec-fetch-site");
  if ((site && site !== "same-origin") || BOT.test(request.headers.get("user-agent") ?? "")) return done();
  const read = await readLimitedBody(request, 1024);
  if (!read.ok) return read.response;
  let payload: unknown;
  try {
    payload = JSON.parse(read.body);
  } catch {
    return done();
  }
  const event = EventSchema.safeParse(payload);
  if (!event.success) return done();

  const client = createSupabaseServiceClient();
  const { count, error } = await client
    .from("store_events")
    .select("id", { count: "exact", head: true })
    .eq("session_id", event.data.session)
    .gte("created_at", new Date(Date.now() - 60 * 60 * 1_000).toISOString());
  if (error || (count ?? 0) >= MAX_PER_SESSION_HOUR) return done();
  // An unknown product (deleted meanwhile) fails its foreign key; that view simply isn't counted.
  await client.from("store_events").insert({ session_id: event.data.session, type: event.data.type, product_id: event.data.productId ?? null });
  return done();
}

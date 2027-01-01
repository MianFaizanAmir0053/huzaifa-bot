import { afterCatalogChange } from "@/catalog/admin/catalog-data";
import { getPosSecret } from "@/config/env";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { addArrivals } from "@/pos/arrivals";
import { notePosProblem, type PosProblem } from "@/pos/problem";
import { receivePosReport } from "@/pos/receive";
import type { PosReport } from "@/pos/report";
import { savePosReport, type SavedPosReport } from "@/pos/store";

export const runtime = "nodejs";

// The program on the shop PC reports the till's stock and prices (Candela POS). They replace ours for every code we know;
// names, photos and sizes stay as they are, but for the size of a last piece once new ones arrive (photos/sizes.ts). A
// code in stock that we don't know yet becomes a product on sale (pos/arrivals.ts). The bot answers with them at once, the
// website within 20 seconds (it keeps a copy of the catalog that long: storefront/catalog.ts).
export async function POST(request: Request): Promise<Response> {
  let secret;
  let supabase;
  try {
    secret = getPosSecret();
    supabase = createSupabaseServiceClient();
  } catch {
    return Response.json({ error: "Server configuration is invalid" }, { status: 503 });
  }
  const note = (kind: PosProblem["kind"]) => notePosProblem(supabase, kind);
  const save = async (report: PosReport): Promise<SavedPosReport> => {
    const saved = await savePosReport(supabase, report);
    if (!saved.ok) return saved;
    const { sync, productIds, failed } = await addArrivals(supabase, saved.sync);
    if (failed) await note("arrivals");
    if (productIds.length) afterCatalogChange(productIds);
    return { ok: true, sync };
  };
  return receivePosReport(request, secret, save, note);
}

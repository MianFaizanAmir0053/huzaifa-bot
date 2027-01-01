import { SIGNATURE_MAX_AGE_SECONDS, verifyGatewaySignature } from "../security/gateway-signature";
import { readLimitedBody } from "../security/request-body";
import type { PosProblem } from "./problem";
import { parsePosReport, type PosReport } from "./report";
import type { SavedPosReport } from "./store";

// Room for MAX_POS_ITEMS items with long names.
const MAX_POS_BODY_BYTES = 256 * 1024;

// Signed just now, in the form the shop PC signs, but with another key. Not a stray request, nor the PC's clock being off:
// for that it tries again with the website's time.
function signedWithAnotherKey(request: Request): boolean {
  const age = Math.abs(Date.now() / 1_000 - Number(request.headers.get("x-huzaifa-timestamp") ?? Number.NaN));
  return age <= SIGNATURE_MAX_AGE_SECONDS && /^[a-f0-9]{64}$/i.test(request.headers.get("x-huzaifa-signature") ?? "");
}

// POST /api/pos/stock, without its settings and database: the route passes those in. `note`: keeps why a report failed,
// for the admin.
export async function receivePosReport(
  request: Request,
  secret: string,
  save: (report: PosReport) => Promise<SavedPosReport>,
  note: (kind: PosProblem["kind"]) => Promise<void>,
): Promise<Response> {
  const read = await readLimitedBody(request, MAX_POS_BODY_BYTES);
  if (!read.ok) return read.response;
  const authenticated = verifyGatewaySignature({
    body: read.body,
    timestamp: request.headers.get("x-huzaifa-timestamp"),
    signature: request.headers.get("x-huzaifa-signature"),
    secret,
  });
  if (!authenticated) {
    if (signedWithAnotherKey(request)) await note("key");
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(read.body);
  } catch {
    await note("format");
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = parsePosReport(payload);
  if (!parsed.ok) {
    await note("format");
    return Response.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const saved = await save(parsed.report);
    if (!saved.ok) {
      await note("save");
      return Response.json({ error: saved.error }, { status: 503 });
    }
    return Response.json({ ...saved.sync, refused: parsed.refused });
  } catch (error) {
    console.error("Saving the till's report failed", { items: parsed.report.items.length, error });
    await note("save");
    return Response.json({ error: "Could not save the report" }, { status: 500 });
  }
}

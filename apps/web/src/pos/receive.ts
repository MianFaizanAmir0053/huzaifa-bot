import { verifyGatewaySignature } from "../security/gateway-signature";
import { readLimitedBody } from "../security/request-body";
import { parsePosReport, type PosReport } from "./report";
import type { SavedPosReport } from "./store";

// Room for MAX_POS_ITEMS items with long names.
const MAX_POS_BODY_BYTES = 256 * 1024;

// POST /api/pos/stock, without its settings and database: the route passes those in.
export async function receivePosReport(request: Request, secret: string, save: (report: PosReport) => Promise<SavedPosReport>): Promise<Response> {
  const read = await readLimitedBody(request, MAX_POS_BODY_BYTES);
  if (!read.ok) return read.response;
  const authenticated = verifyGatewaySignature({
    body: read.body,
    timestamp: request.headers.get("x-huzaifa-timestamp"),
    signature: request.headers.get("x-huzaifa-signature"),
    secret,
  });
  if (!authenticated) return Response.json({ error: "Unauthorized" }, { status: 401 });

  let payload: unknown;
  try {
    payload = JSON.parse(read.body);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = parsePosReport(payload);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });

  try {
    const saved = await save(parsed.report);
    if (!saved.ok) return Response.json({ error: saved.error }, { status: 503 });
    return Response.json({ ...saved.sync, refused: parsed.refused });
  } catch (error) {
    console.error("Saving the till's report failed", { items: parsed.report.items.length, error });
    return Response.json({ error: "Could not save the report" }, { status: 500 });
  }
}

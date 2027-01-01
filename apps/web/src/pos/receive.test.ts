import { afterEach, describe, expect, it, vi } from "vitest";
import { createGatewaySignature } from "../security/gateway-signature";
import { receivePosReport } from "./receive";
import type { PosReport } from "./report";
import { POS_MIGRATION, savePosReport, type PosSync } from "./store";

const secret = "this-is-a-test-secret-with-32-characters";
const none = { count: 0, items: [] };
const sync: PosSync = { saved: 1, older: 0, stockChanged: 1, priceChanged: 0, items: 1, unmatched: { ...none, inStock: 0 }, stockDiffers: none, priceDiffers: none };

const reportOf = (...items: unknown[]) => JSON.stringify({ readAt: new Date().toISOString(), items });

function signed(body: string, options: { secret?: string; ageSeconds?: number; sentBody?: string } = {}): Request {
  const timestamp = String(Math.floor(Date.now() / 1_000) - (options.ageSeconds ?? 0));
  return new Request("http://localhost/api/pos/stock", {
    method: "POST",
    headers: { "x-huzaifa-timestamp": timestamp, "x-huzaifa-signature": createGatewaySignature(body, timestamp, options.secret ?? secret) },
    body: options.sentBody ?? body,
  });
}

const quietly = async () => {};
const saver = () => vi.fn(async (report: PosReport) => ({ ok: true as const, sync: { ...sync, saved: report.items.length } }));

afterEach(() => vi.restoreAllMocks());

describe("the address the till reports to", () => {
  it("saves a signed report and answers what became of it", async () => {
    const save = saver();
    const response = await receivePosReport(signed(reportOf({ code: "sb1", quantity: 4, retailPrice: 990 }, { code: "SB2" })), secret, save, quietly);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ...sync, refused: [{ code: "SB2", reason: expect.stringContaining("quantity") }] });
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0]?.[0].items).toMatchObject([{ code: "SB1", quantity: 4, retailPrice: 990 }]);
  });

  it("takes nothing that isn't signed with the shop PC's secret, or was signed long ago or for another text", async () => {
    const save = saver();
    const body = reportOf({ code: "SB1", quantity: 4 });
    const requests = [
      new Request("http://localhost/api/pos/stock", { method: "POST", body }),
      signed(body, { secret: "another-secret-that-has-32-characters!" }),
      signed(body, { ageSeconds: 6 * 60 }),
      signed(body, { sentBody: body.replace("4", "9") }),
    ];
    const note = vi.fn(quietly);
    const noted = [];
    for (const request of requests) {
      note.mockClear();
      expect((await receivePosReport(request, secret, save, note)).status).toBe(401);
      noted.push(note.mock.calls.flat());
    }
    expect(save).not.toHaveBeenCalled();
    // A stray request and a clock that is off are no wrong key.
    expect(noted).toEqual([[], ["key"], [], ["key"]]);
  });

  it("refuses what isn't a report", async () => {
    const save = saver();
    const note = vi.fn(quietly);
    expect((await receivePosReport(signed("{"), secret, save, note)).status).toBe(400);
    expect((await receivePosReport(signed("{}"), secret, save, note)).status).toBe(400);
    expect(note.mock.calls).toEqual([["format"], ["format"]]);
    expect((await receivePosReport(signed(reportOf({ code: "SB1", quantity: 1, name: "x".repeat(300_000) })), secret, save, note)).status).toBe(413);
    expect(save).not.toHaveBeenCalled();
  });

  it("says when it could not save, without the database's own words", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const note = vi.fn(quietly);
    const response = await receivePosReport(signed(reportOf()), secret, async () => {
      throw new Error("connection to 10.0.0.5 refused");
    }, note);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("10.0.0.5");
    expect((await receivePosReport(signed(reportOf()), secret, async () => ({ ok: false, error: "no table" }), note)).status).toBe(503);
    expect(note.mock.calls).toEqual([["save"], ["save"]]);
  });
});

describe("saving a report", () => {
  const report: PosReport = { readAt: "2026-12-26T10:00:00.000Z", items: [] };
  const database = (answer: unknown) => {
    const rpc = vi.fn(async () => answer);
    return { rpc, client: { rpc } as unknown as Parameters<typeof savePosReport>[0] };
  };

  it("hands the report to the database in one call", async () => {
    const { rpc, client } = database({ data: sync, error: null });
    expect(await savePosReport(client, report)).toEqual({ ok: true, sync });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("sync_pos_items", { p_read_at: report.readAt, p_items: [] });
  });

  it("names the migration while the database doesn't have it, and the shop PC tries again later", async () => {
    const { client } = database({ data: null, error: { code: "PGRST202", message: "Could not find the function public.sync_pos_items in the schema cache" } });
    const response = await receivePosReport(signed(reportOf()), secret, (parsed) => savePosReport(client, parsed), quietly);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: expect.stringContaining(POS_MIGRATION) });
  });

  it("fails on any other database error", async () => {
    const { client } = database({ data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } });
    await expect(savePosReport(client, report)).rejects.toThrow("statement timeout");
  });
});

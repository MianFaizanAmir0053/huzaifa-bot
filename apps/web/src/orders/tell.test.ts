import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SendResult } from "../gateway/admin-client";
import { REASON } from "./reasons";
import { settleRequest, tellThem } from "./tell";

type Row = Record<string, unknown>;
const ORDER = { chatId: "check-1@c.us", conversationId: "c1", number: 1001 };
const DOWN = { code: "08006", message: "connection failure" };
afterEach(() => vi.restoreAllMocks());

function messages({ down = false } = {}) {
  const written: [string, Row][] = [];
  const service = {
    from: () => ({
      insert: (row: Row) => (written.push(["insert", row]), { select: () => ({ single: async () => (down ? { data: null, error: DOWN } : { data: { id: "m1" }, error: null }) }) }),
      update: (row: Row) => ({ eq: async (_column: string, id: string) => (written.push([id, row]), { error: null }) }),
    }),
  };
  return { service: service as unknown as SupabaseClient, written };
}

describe("tellThem", () => {
  const sending = (result: SendResult) => vi.fn(async () => result);

  it("writes the message in the chat first, as the shop's own, and then sends it", async () => {
    const { service, written } = messages();
    const send = sending({ ok: true, providerMessageId: "p1" });
    expect(await tellThem(service, ORDER, "It's on its way", send)).toEqual({ sent: true });
    expect(send).toHaveBeenCalledExactlyOnceWith("check-1@c.us", "It's on its way");
    // A "human" one would mean that the owner has taken over the chat.
    expect(written).toEqual([
      ["insert", expect.objectContaining({ conversation_id: "c1", direction: "outbound", source: "agent", content_type: "text", text_content: "It's on its way", delivery_state: "pending" })],
      ["m1", { delivery_state: "sent", provider_message_id: "p1" }],
    ]);
  });

  it("says why nothing was sent", async () => {
    const { service, written } = messages();
    expect(await tellThem(service, ORDER, "hi", sending({ ok: false, reason: "not_ready", error: "WhatsApp isn't connected." }))).toEqual({ sent: false, why: "WhatsApp isn't connected.", unsure: false });
    expect(written[1]).toEqual(["m1", { delivery_state: "failed" }]);
    expect(await tellThem(service, ORDER, "hi", sending({ ok: false, reason: "not_configured", error: "Set GATEWAY_BASE_URL" }))).toEqual({ sent: false, why: "This website can't reach the bot yet.", unsure: false });
  });

  it("leaves one open that may have arrived", async () => {
    const { service, written } = messages();
    expect(await tellThem(service, ORDER, "hi", sending({ ok: false, reason: "unsure", error: "Look in the chat." }))).toEqual({ sent: false, why: "Look in the chat.", unsure: true });
    expect(written).toHaveLength(1);
  });

  it("sends it also when it can't be written down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { service, written } = messages({ down: true });
    expect(await tellThem(service, ORDER, "hi", sending({ ok: true, providerMessageId: "p1" }))).toEqual({ sent: true });
    expect(written).toHaveLength(1);
  });

  it("knows an order without a chat", async () => {
    const send = sending({ ok: true, providerMessageId: "p1" });
    expect(await tellThem(messages().service, { ...ORDER, chatId: null }, "hi", send)).toEqual({ sent: false, why: "This order has no chat.", unsure: false });
    expect(send).not.toHaveBeenCalled();
  });
});

describe("settleRequest", () => {
  const chat = (state: string, ...handoffs: { reason: string; resolved_at: string | null }[]) => {
    const rpc = vi.fn(async () => ({ error: null }));
    const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: { state, handoffs } }) };
    return { client: { from: () => query, rpc } as unknown as SupabaseClient, rpc };
  };
  const open = (reason: string) => ({ reason, resolved_at: null });
  const settled = async (update: Parameters<typeof settleRequest>[2], ...chatArgs: Parameters<typeof chat>) => {
    const { client, rpc } = chat(...chatArgs);
    await settleRequest(client, ORDER, update);
    return rpc.mock.calls.length > 0;
  };

  it("lets the bot go on once they have their answer", async () => {
    const { client, rpc } = chat("handoff_requested", open(REASON.paid(1001)), { reason: "Complaint", resolved_at: "2026-09-01T10:00:00Z" });
    await settleRequest(client, ORDER, "confirmed");
    expect(rpc).toHaveBeenCalledExactlyOnceWith("resume_bot", { p_conversation_id: "c1" });
  });

  it("leaves the chat with the owner when there's more to answer, or the owner is in it", async () => {
    expect(await settled("confirmed", "handoff_requested", open(REASON.paid(1001)), open("Complaint"))).toBe(false);
    expect(await settled("confirmed", "handoff_requested", open(REASON.paid(1002)))).toBe(false);
    expect(await settled("confirmed", "handoff_requested", open(REASON.change(1001)))).toBe(false);
    expect(await settled("cancelled", "handoff_requested", open(REASON.change(1001)))).toBe(true);
    expect(await settled("confirmed", "human_active", open(REASON.paid(1001)))).toBe(false);
    expect(await settled("confirmed", "bot_active")).toBe(false);
  });
});

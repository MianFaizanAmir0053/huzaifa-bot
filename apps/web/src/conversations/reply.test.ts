import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SendResult } from "../gateway/admin-client";
import { replyAsTeam } from "./reply";

const CHAT = { conversationId: "c1", chatId: "check-1@c.us" };
const NOW = new Date("2027-01-01T10:00:00Z");
const AT = NOW.toISOString();
const DOWN = { code: "08006", message: "connection failure" };
afterEach(() => vi.restoreAllMocks());

// Notes what was done to which table, in order.
function database(down: string[] = []) {
  const done: string[] = [];
  const written: Record<string, unknown>[] = [];
  const from = (table: string) => {
    const answer = (what: string) => ({ error: down.includes(`${what} ${table}`) ? DOWN : null });
    const filters = (what: string) => {
      const query = { eq: () => query, is: () => query, then: (resolve: (value: unknown) => unknown) => resolve(answer(what)) };
      return query;
    };
    return {
      insert: (row: Record<string, unknown>) => {
        done.push(`insert ${table}`);
        written.push(row);
        return { select: () => ({ single: async () => ({ ...answer("insert"), data: answer("insert").error ? null : { id: "m1" } }) }) };
      },
      update: (row: Record<string, unknown>) => (done.push(`update ${table}`), written.push(row), filters("update")),
      delete: () => (done.push(`delete ${table}`), filters("delete")),
    };
  };
  return { service: { from } as unknown as SupabaseClient, done, written };
}
const sending = (result: SendResult) => vi.fn(async () => result);

describe("replyAsTeam", () => {
  it("writes the reply down as a person's, sends it once and turns the bot off", async () => {
    const { service, done, written } = database();
    const send = sending({ ok: true, providerMessageId: "p1" });
    expect(await replyAsTeam(service, CHAT, "Medium is here", send, NOW)).toEqual({ sent: true });
    expect(send).toHaveBeenCalledExactlyOnceWith("check-1@c.us", "Medium is here");
    expect(done).toEqual(["insert messages", "update messages", "update conversations", "update handoffs"]);
    expect(written).toEqual([
      expect.objectContaining({ conversation_id: "c1", direction: "outbound", source: "human", text_content: "Medium is here", delivery_state: "pending", occurred_at: AT }),
      { delivery_state: "sent", provider_message_id: "p1" },
      { state: "human_active", last_message_at: AT },
      { accepted_at: AT },
    ]);
  });

  it("leaves no trace of a reply that didn't go out, and the bot as it was", async () => {
    const { service, done } = database();
    expect(await replyAsTeam(service, CHAT, "hi", sending({ ok: false, reason: "not_ready", error: "WhatsApp isn't connected." }), NOW)).toEqual({ sent: false, error: "WhatsApp isn't connected." });
    expect(done).toEqual(["insert messages", "delete messages"]);
  });

  it("doesn't name settings to the team", async () => {
    const result = await replyAsTeam(database().service, CHAT, "hi", sending({ ok: false, reason: "not_configured", error: "Set GATEWAY_BASE_URL" }), NOW);
    expect(result).toEqual({ sent: false, error: "This website can't reach the bot yet. Reply in WhatsApp instead." });
  });

  it("keeps one that may have arrived, and warns against sending it twice", async () => {
    const { service, done } = database();
    expect(await replyAsTeam(service, CHAT, "hi", sending({ ok: false, reason: "unsure", error: "No answer" }), NOW)).toEqual({ sent: true, warning: expect.stringContaining("may not have arrived") });
    expect(done).toEqual(["insert messages", "update conversations", "update handoffs"]);
  });

  it("sends nothing that it can't write down: the bot would talk over it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const send = sending({ ok: true, providerMessageId: "p1" });
    expect(await replyAsTeam(database(["insert messages"]).service, CHAT, "hi", send, NOW)).toMatchObject({ sent: false });
    expect(send).not.toHaveBeenCalled();
  });

  it("says when the bot couldn't be turned off", async () => {
    expect(await replyAsTeam(database(["update conversations"]).service, CHAT, "hi", sending({ ok: true, providerMessageId: "p1" }), NOW)).toEqual({ sent: true, warning: expect.stringContaining("still on") });
  });
});

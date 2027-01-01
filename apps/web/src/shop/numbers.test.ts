import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { SendResult } from "../gateway/admin-client";
import { loadAdminChat, saveAdminNumber, saveWebsiteNumber } from "./numbers";
import { DEFAULT_SHOP_SETTINGS, parseShopSettings, type ShopSettings } from "./settings";

const SAVED: ShopSettings = {
  ...DEFAULT_SHOP_SETTINGS,
  shopName: "Test Shop",
  takesOrders: true,
  paymentAccounts: "Test Bank",
  storefront: { ...DEFAULT_SHOP_SETTINGS.storefront, heroTitle: "Eid edit", whatsappNumber: "923000000001" },
};

// The private bucket that holds the settings file.
function fakeShop() {
  let file = JSON.stringify(SAVED);
  const storage = {
    getBucket: async () => ({ data: {} }),
    from: () => ({
      download: async () => ({ data: { text: async () => file }, error: null }),
      upload: async (_path: string, body: Blob) => ((file = await body.text()), { error: null }),
    }),
  };
  return { client: { storage } as unknown as SupabaseClient, settings: () => parseShopSettings(JSON.parse(file)) };
}

const sends = (result: SendResult) => vi.fn(async (_chatId: string, _text: string) => result);
const SENT: SendResult = { ok: true, providerMessageId: "m1" };

describe("the shop's two WhatsApp numbers", () => {
  it("sends alerts to the admin number once it is saved, tells that phone so, and changes nothing else", async () => {
    const shop = fakeShop();
    const send = sends(SENT);
    const state = await saveAdminNumber(shop.client, " +92 300 1234567 ", send);
    expect(shop.settings()).toStrictEqual({ ...SAVED, adminNumber: "923001234567" });
    expect(send.mock.calls).toEqual([["923001234567@c.us", expect.stringContaining("the Test Shop bot")]]);
    expect(state.message).toContain("0300 1234567");
    expect(await loadAdminChat(shop.client)).toBe("923001234567@c.us");
  });

  it("neither saves nor messages a number that isn't whole", async () => {
    const shop = fakeShop();
    const send = sends(SENT);
    for (const typed of ["", "0300 12345", "0300 1234567 8", "my phone"]) expect(await saveAdminNumber(shop.client, typed, send)).toEqual({ error: expect.stringContaining("Not saved") });
    expect(send).not.toHaveBeenCalled();
    expect(shop.settings()).toStrictEqual(SAVED);
  });

  it("says what became of the test message", async () => {
    const shop = fakeShop();
    const failed = (reason: Exclude<SendResult, { ok: true }>["reason"]) => saveAdminNumber(shop.client, "0300 1234567", sends({ ok: false, reason, error: "" }));
    // WhatsApp refused it, or nobody knows: the number may be wrong.
    expect(await failed("unsure")).toEqual({ error: expect.stringMatching(/^Saved, but .*0300 1234567/) });
    // The bot is offline: the number may well be right.
    for (const reason of ["not_configured", "not_ready", "rate_limited", "rejected"] as const) expect(await failed(reason)).toEqual({ message: expect.stringContaining("save again") });
    expect(shop.settings().adminNumber).toBe("923001234567");
  });

  it("puts the bot's number on the website, and changes nothing else", async () => {
    const shop = fakeShop();
    await saveWebsiteNumber(shop.client, "923001234567");
    expect(shop.settings()).toStrictEqual({ ...SAVED, storefront: { ...SAVED.storefront, whatsappNumber: "923001234567" } });
  });
});

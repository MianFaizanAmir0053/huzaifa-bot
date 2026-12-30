import { describe, expect, it } from "vitest";
import { botTakesOrders, DEFAULT_SHOP_SETTINGS, karachiDayStart, parseShopSettings, settingsHints } from "./settings";

describe("shop settings", () => {
  it("starts the day at midnight Pakistan time", () => {
    // 01:30 on Oct 7 in Karachi is still Oct 6 in UTC.
    expect(karachiDayStart(new Date("2026-10-06T20:30:00.000Z")).toISOString()).toBe("2026-10-06T19:00:00.000Z");
    expect(karachiDayStart(new Date("2026-10-06T10:00:00.000Z")).toISOString()).toBe("2026-10-05T19:00:00.000Z");
  });

  it("still reads settings saved while the bot took orders, without the order keys", () => {
    const saved = {
      ...DEFAULT_SHOP_SETTINGS,
      deliveryFeePkr: 250,
      ordersEnabled: true,
      cartReminderMinutes: 60,
      ownerFollowUps: true,
      storefront: { ...DEFAULT_SHOP_SETTINGS.storefront, heroTitle: "Eid edit", checkoutEnabled: true, codEnabled: true, bankDetails: "Account 0123" },
    };
    // Not the defaults: a file that failed to parse would come back as DEFAULT_SHOP_SETTINGS.
    expect(parseShopSettings(saved)).toStrictEqual({ ...DEFAULT_SHOP_SETTINGS, deliveryFeePkr: 250, storefront: { ...DEFAULT_SHOP_SETTINGS.storefront, heroTitle: "Eid edit" } });
  });

  it("takes orders only with the switch on and accounts to send", () => {
    expect(botTakesOrders(DEFAULT_SHOP_SETTINGS)).toBe(false);
    expect(botTakesOrders({ takesOrders: true, paymentAccounts: "" })).toBe(false);
    expect(botTakesOrders({ takesOrders: false, paymentAccounts: "Test Bank" })).toBe(false);
    expect(botTakesOrders({ takesOrders: true, paymentAccounts: "Test Bank" })).toBe(true);
  });

  it("points out what doesn't fit together", () => {
    expect(settingsHints(DEFAULT_SHOP_SETTINGS)).toEqual([]);
    expect(settingsHints({ ...DEFAULT_SHOP_SETTINGS, openHour: 11, closeHour: 10 })).toEqual(['The shop counts as open from 11am to 10am, 23 hours a day: check "Closes".']);
    for (const [openHour, closeHour] of [[11, 22], [0, 24], [9, 24], [14, 2]]) expect(settingsHints({ ...DEFAULT_SHOP_SETTINGS, openHour: openHour!, closeHour: closeHour! })).toEqual([]);
    const payment = "Cash on delivery everywhere in Pakistan";
    expect(settingsHints({ ...DEFAULT_SHOP_SETTINGS, payment })).toEqual([]);
    const taking = { ...DEFAULT_SHOP_SETTINGS, takesOrders: true, paymentAccounts: "Test Bank" };
    expect(settingsHints({ ...taking, payment })).toHaveLength(2);
    expect(settingsHints({ ...taking, payment: "Pay by bank transfer first", deliveryFeePkr: 250 })).toEqual([]);
  });
});

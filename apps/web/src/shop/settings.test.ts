import { describe, expect, it } from "vitest";
import { adminChat, botTakesOrders, DEFAULT_SHOP_SETTINGS, karachiDayStart, offersCash, offersCashFor, parseShopSettings, settingsHints, ShopSettingsSchema } from "./settings";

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

  it("reads settings saved before there were product facts, and drops only a broken line", () => {
    expect(parseShopSettings({ about: "Test shop" }).productFacts).toEqual([]);
    const line = { id: "a", covers: "sweatshirts", fact: "Fleece, round neck" };
    expect(parseShopSettings({ about: "Test shop", productFacts: [line, { id: "b", covers: 5 }] })).toMatchObject({ about: "Test shop", productFacts: [line] });
  });

  it("sends alerts to the admin number, or to the server's while none is saved", () => {
    // Settings saved before there was a field for it.
    const before = parseShopSettings({ shopName: "Test Shop" });
    expect(adminChat(before, "923000000001@c.us")).toBe("923000000001@c.us");
    expect(adminChat(before, undefined)).toBeUndefined();
    expect(adminChat({ adminNumber: "923001234567" }, "923000000001@c.us")).toBe("923001234567@c.us");
    for (const wrong of ["0300 1234567", "+923001234567", "92300"]) expect(ShopSettingsSchema.safeParse({ adminNumber: wrong }).success).toBe(false);
  });

  it("takes orders only with the switch on and accounts to send", () => {
    expect(botTakesOrders(DEFAULT_SHOP_SETTINGS)).toBe(false);
    expect(botTakesOrders({ takesOrders: true, paymentAccounts: "" })).toBe(false);
    expect(botTakesOrders({ takesOrders: false, paymentAccounts: "Test Bank" })).toBe(false);
    expect(botTakesOrders({ takesOrders: true, paymentAccounts: "Test Bank" })).toBe(true);
  });

  it("offers cash on delivery only when it is ticked, the bot takes orders, and the order isn't too dear", () => {
    const taking = { ...DEFAULT_SHOP_SETTINGS, takesOrders: true, paymentAccounts: "Test Bank" };
    // Settings saved before there was a tick for it.
    expect(parseShopSettings({ takesOrders: true, paymentAccounts: "Test Bank" })).toMatchObject({ cashOnDelivery: false, codUpToPkr: null });
    expect(offersCash(taking)).toBe(false);
    expect(offersCash({ ...taking, cashOnDelivery: true })).toBe(true);
    expect(offersCash({ ...DEFAULT_SHOP_SETTINGS, cashOnDelivery: true })).toBe(false);
    expect(offersCashFor(1_000_000, { ...taking, cashOnDelivery: true })).toBe(true);
    expect(offersCashFor(5_000, { ...taking, cashOnDelivery: true, codUpToPkr: 5_000 })).toBe(true);
    expect(offersCashFor(5_001, { ...taking, cashOnDelivery: true, codUpToPkr: 5_000 })).toBe(false);
    expect(offersCashFor(100, { ...taking, codUpToPkr: 5_000 })).toBe(false);
    for (const wrong of [0, -5, Number.NaN]) expect(ShopSettingsSchema.safeParse({ codUpToPkr: wrong }).success).toBe(false);
  });

  it("points out where the settings on cash on delivery don't fit", () => {
    const cash = { ...DEFAULT_SHOP_SETTINGS, cashOnDelivery: true };
    expect(settingsHints(cash)).toEqual(["The bot offers cash on delivery only once it takes orders: tick that too."]);
    const taking = { ...cash, takesOrders: true, paymentAccounts: "Test Bank", deliveryFeePkr: 250 };
    expect(settingsHints({ ...taking, payment: "Bank transfer or COD" })).toEqual([]);
    expect(settingsHints({ ...taking, payment: "Bank transfer" })).toEqual([expect.stringContaining("doesn't mention cash on delivery")]);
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

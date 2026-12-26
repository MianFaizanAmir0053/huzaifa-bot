import { describe, expect, it } from "vitest";
import { DEFAULT_SHOP_SETTINGS, karachiDayStart, parseShopSettings } from "./settings";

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
});

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_SHOP_SETTINGS, oddHours, ShopSettingsSchema, type ShopSettings } from "../shop/settings";
import { trackText } from "./chat";
import { deliveryFee, orderSteps, PAGES, pagesOf, questionsOf, safeJson } from "./pages";

const shop = (change: Partial<ShopSettings> = {}): ShopSettings => ShopSettingsSchema.parse({ ...DEFAULT_SHOP_SETTINGS, shopName: "Test Shop", ...change });
const withChat = { storefront: { ...DEFAULT_SHOP_SETTINGS.storefront, whatsappNumber: "923001234567", sizeGuide: "M: chest 38-40" } };
const store = new URL("../app/(store)/", import.meta.url);

describe("the pages about the shop", () => {
  it("has a page for every link, and sends none of them elsewhere", () => {
    const config = readFileSync(new URL("../../next.config.ts", import.meta.url), "utf8");
    for (const { href } of PAGES) {
      expect(readdirSync(new URL(`.${href}/`, store))).toContain("page.tsx");
      expect(config).not.toContain(`"${href}"`);
    }
  });

  it("links to the size guide and to orders only where there is something to open", () => {
    const hrefs = (settings: ShopSettings) => pagesOf(settings).map(({ href }) => href);
    expect(hrefs(shop())).not.toEqual(expect.arrayContaining(["/size-guide"]));
    expect(hrefs(shop())).not.toEqual(expect.arrayContaining(["/track"]));
    expect(hrefs(shop(withChat))).toEqual(PAGES.map(({ href }) => href));
  });

  it("promises nothing the owner hasn't set", () => {
    const said = JSON.stringify(questionsOf(shop(withChat)));
    expect(said).not.toMatch(/cash on delivery|refund|free delivery|\bdays?\b|guarantee|original/i);
    expect(deliveryFee(shop())).toBe("");
    expect(orderSteps(shop(withChat)).join(" ")).not.toMatch(/total|payment/i);
  });

  it("says what delivery costs as it is set", () => {
    expect(deliveryFee(shop({ deliveryFeePkr: 250 }))).toBe("Delivery is Rs 250.");
    expect(deliveryFee(shop({ deliveryFeePkr: 250, freeDeliveryFromPkr: 5_000 }))).toBe("Delivery is Rs 250, and free from Rs 5,000.");
    expect(deliveryFee(shop({ deliveryFeePkr: 0 }))).toBe("Delivery is free.");
  });

  it("speaks of cash on delivery once the bot offers it, and never shows the accounts", () => {
    const taking = shop({ ...withChat, takesOrders: true, paymentAccounts: "Test Bank 000111222", payment: "Bank transfer." });
    expect(JSON.stringify(questionsOf(taking))).not.toMatch(/cash on delivery/i);
    const cash = { ...taking, cashOnDelivery: true, codUpToPkr: 8_000 };
    expect(questionsOf(cash).find(({ ask }) => /cash on delivery/i.test(ask))?.answer).toContain("up to Rs 8,000");
    expect(JSON.stringify([questionsOf(cash), orderSteps(cash)])).not.toContain("000111222");
  });

  it("no page reads the accounts, the team's number or the notes for the bot", () => {
    const files = readdirSync(store, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".tsx"));
    for (const name of files) expect(readFileSync(new URL(name.replaceAll("\\", "/"), store), "utf8"), name).not.toMatch(/paymentAccounts|adminNumber|exampleChats|toneNotes/);
  });

  it("doesn't show hours that can't be meant", () => {
    expect(oddHours({ openHour: 11, closeHour: 10 })).toBe(true);
    expect(oddHours({ openHour: 11, closeHour: 22 })).toBe(false);
    // All day.
    expect(oddHours({ openHour: 0, closeHour: 24 })).toBe(false);
  });

  it("writes the question about an order, with or without its number", () => {
    expect(trackText("1001")).toBe("Assalam o Alaikum, where is my order #1001?");
    expect(trackText("")).toBe("Assalam o Alaikum, where is my order?");
  });

  it("keeps text from ending the script it is in", () => {
    expect(safeJson({ a: "</script>" })).toBe('{"a":"\\u003c/script>"}');
  });
});

import { describe, expect, it } from "vitest";
import { productChatHref, productChatText, productOrderHref, productOrderText, readOrders, searchChatHref, shopChatHref, withoutPageText } from "./chat";

const jeans = { name: "Levi's 511 Slim Jeans", color: "Dark Blue", sku: "LV-511", href: "/product/lv-511", pricePkr: 9500 };
const site = "https://shop.example.com/";

describe("catalog chat links", () => {
  it("names the product, its colour and code, and links its page", () => {
    expect(productChatText(jeans, site)).toBe("Assalam o Alaikum, I have a question about Levi's 511 Slim Jeans (Dark Blue), code LV-511. https://shop.example.com/product/lv-511");
  });

  it("doesn't repeat a colour that is already in the name, and works without an address", () => {
    expect(productChatText({ ...jeans, name: "Dark Blue Slim Jeans" })).toBe("Assalam o Alaikum, I have a question about Dark Blue Slim Jeans, code LV-511.");
  });

  it("opens the shop's WhatsApp with that message, or nothing without a number", () => {
    const href = productChatHref("923001234567", jeans);
    expect(href?.startsWith("https://wa.me/923001234567?text=")).toBe(true);
    expect(decodeURIComponent(href!.split("?text=")[1]!)).toBe(productChatText(jeans));
    expect(productChatHref("", jeans)).toBeNull();
    expect(shopChatHref("923001234567")).toBe("https://wa.me/923001234567");
    expect(decodeURIComponent(searchChatHref("923001234567", " black hoodie ")!)).toBe("https://wa.me/923001234567?text=Assalam o Alaikum, do you have black hoodie?");
    expect(searchChatHref("", "black hoodie")).toBeNull();
    expect(shopChatHref("")).toBeNull();
  });
});

describe("what the customer typed themselves", () => {
  it("is the message without what our pages write and without links", () => {
    expect(withoutPageText(productChatText(jeans, site))).toBe("");
    expect(withoutPageText(`${productChatText(jeans, site)} ye 32 mein hai?`)).toBe("ye 32 mein hai?");
    expect(withoutPageText("Assalam o Alaikum, do you have black hoodie?")).toBe("");
    expect(withoutPageText(`${productOrderText({ ...jeans, pricePkr: 9500 }, { label: "32", value: "32" }, site)}\njaldi bhej dena`)).toBe("jaldi bhej dena");
    expect(withoutPageText("Assalam o alaikum, hoodie hai?")).toBe("Assalam o alaikum, hoodie hai?");
  });
});

describe("the order button's message", () => {
  const size = { label: "32", value: "32" };
  const large = { label: "L", value: "L", fits: "chest 41-43 in" };

  it("has the item, the size, the code, the price and the page with that size", () => {
    const text = productOrderText(jeans, size, site);
    expect(text).toBe("Assalam o Alaikum, I want to order:\nLevi's 511 Slim Jeans (Dark Blue)\n*Size: 32*\nCode: LV-511\nPrice: Rs 9,500\nhttps://shop.example.com/product/lv-511?size=32");
    expect(decodeURIComponent(productOrderHref("923001234567", jeans, size, site)!.split("?text=")[1]!)).toBe(text);
    expect(productOrderHref("", jeans, size, site)).toBeNull();
  });

  it("is read back as written, whatever the size", () => {
    expect(readOrders(productOrderText(jeans, size, site))).toEqual({ orders: [{ code: "LV-511", size: "32", unsure: false }], rest: "" });
    expect(productOrderText(jeans, large)).toContain("\n*Size: L* (chest 41-43 in)\n");
    expect(readOrders(productOrderText(jeans, large, site))).toEqual({ orders: [{ code: "LV-511", size: "L", unsure: false }], rest: "" });
    expect(readOrders(productOrderText(jeans, { label: "5-6 years", value: "5-6-years" }, site)).orders).toEqual([{ code: "LV-511", size: "5-6 years", unsure: false }]);
    expect(readOrders(productOrderText(jeans, "unsure", site))).toEqual({ orders: [{ code: "LV-511", size: null, unsure: true }], rest: "" });
    expect(readOrders(productOrderText(jeans, null, site))).toEqual({ orders: [{ code: "LV-511", size: null, unsure: false }], rest: "" });
    expect(readOrders(productOrderText(jeans, size))).toEqual({ orders: [{ code: "LV-511", size: "32", unsure: false }], rest: "" });
  });

  it("carries the customer's own chest when they entered it", () => {
    const text = productOrderText(jeans, large, site, 42.5);
    expect(text).toContain("\n*Size: L* (chest 41-43 in)\n*My chest: 42.5 in*\nCode: LV-511\n");
    expect(decodeURIComponent(productOrderHref("923001234567", jeans, large, site, 42.5)!.split("?text=")[1]!)).toBe(text);
    expect(readOrders(text)).toEqual({ orders: [{ code: "LV-511", size: "L", unsure: false, chest: 42.5 }], rest: "" });
    expect(readOrders(productOrderText(jeans, "unsure", site, 42)).orders).toEqual([{ code: "LV-511", size: null, unsure: true, chest: 42 }]);
    // Changed by hand in WhatsApp.
    expect(readOrders(text.replace("*My chest: 42.5 in*", "my chest: 104 cm")).orders[0]?.chest).toBe(41);
    expect(readOrders(text.replace("42.5 in", "?")).orders).toEqual([{ code: "LV-511", size: "L", unsure: false }]);
    expect(withoutPageText(`${text}\njaldi bhej dena`)).toBe("jaldi bhej dena");
    expect(productOrderText(jeans, large, site)).not.toContain("My chest");
  });

  it("is read with the size changed, words around it, or a second order after it", () => {
    const text = productOrderText(jeans, size, site);
    expect(readOrders(`Bhai\n${text.replace("32*", "34*").replace(/\n/g, "\r\n")} 2 pieces chahiye\nLahore`)).toEqual({ orders: [{ code: "LV-511", size: "34", unsure: false }], rest: "Bhai\n2 pieces chahiye\nLahore" });
    const cap = productOrderText({ ...jeans, name: "Cap", color: null, sku: "CAP01", href: "/product/cap01" }, null, site);
    expect(readOrders(`${text}\n${cap}`)).toEqual({ orders: [{ code: "LV-511", size: "32", unsure: false }, { code: "CAP01", size: null, unsure: false }], rest: "" });
  });

  it("isn't seen in ordinary messages", () => {
    for (const text of ["I want to order: red kurta", "L size order karna hai", productChatText(jeans, site), ""]) expect(readOrders(text)).toEqual({ orders: [], rest: text });
  });
});

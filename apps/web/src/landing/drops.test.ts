import { describe, expect, it } from "vitest";
import { cleanSignupName, countdownParts, defaultDropMessage, fillDropMessage, isUpcomingDrop, signupsCsv, unreleasedProductIds, whatsappLink, type DropSignup } from "./drops";

const NOW = Date.parse("2026-12-05T12:00:00Z");
const HOUR = 3_600_000;
const at = (offset: number) => new Date(NOW + offset).toISOString();

describe("unreleasedProductIds", () => {
  it("hides the products of drops that are drafts or scheduled, and nothing else", () => {
    const hidden = unreleasedProductIds(
      [
        { isDrop: true, productIds: ["a", "b"], publishedAt: at(HOUR) },
        { isDrop: true, productIds: ["c"], publishedAt: null },
        { isDrop: true, productIds: ["d"], publishedAt: at(-HOUR) },
        { isDrop: false, productIds: ["e"], publishedAt: at(HOUR) },
        { isDrop: false, productIds: ["f"], publishedAt: null },
      ],
      NOW,
    );
    expect([...hidden].sort()).toEqual(["a", "b", "c"]);
  });

  it("keeps a product hidden while any of its drops is still to come", () => {
    const hidden = unreleasedProductIds(
      [
        { isDrop: true, productIds: ["a"], publishedAt: at(-HOUR) },
        { isDrop: true, productIds: ["a"], publishedAt: at(HOUR) },
      ],
      NOW,
    );
    expect(hidden.has("a")).toBe(true);
  });

  it("releases the products the moment the drop opens", () => {
    const pages = [{ isDrop: true, productIds: ["a"], publishedAt: at(0) }];
    expect(unreleasedProductIds(pages, NOW - 1).has("a")).toBe(true);
    expect(unreleasedProductIds(pages, NOW).has("a")).toBe(false);
  });
});

describe("isUpcomingDrop", () => {
  it("is only a drop scheduled for later", () => {
    expect(isUpcomingDrop({ isDrop: true, publishedAt: at(HOUR) }, NOW)).toBe(true);
    expect(isUpcomingDrop({ isDrop: true, publishedAt: at(-HOUR) }, NOW)).toBe(false);
    expect(isUpcomingDrop({ isDrop: true, publishedAt: null }, NOW)).toBe(false);
    expect(isUpcomingDrop({ isDrop: false, publishedAt: at(HOUR) }, NOW)).toBe(false);
  });
});

describe("countdownParts", () => {
  it("splits the time left into days, hours, minutes and seconds", () => {
    expect(countdownParts(2 * 86_400_000 + 3 * HOUR + 4 * 60_000 + 5_999)).toEqual({ days: 2, hours: 3, minutes: 4, seconds: 5 });
  });

  it("never goes below zero", () => {
    expect(countdownParts(-5_000)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  });
});

describe("cleanSignupName", () => {
  it("keeps one tidy line", () => {
    expect(cleanSignupName("  Ayesha \n  Khan ")).toBe("Ayesha Khan");
    expect(cleanSignupName("   ")).toBeNull();
    expect(cleanSignupName(null)).toBeNull();
  });

  it("cuts long names without breaking an emoji", () => {
    const name = cleanSignupName(`${"a".repeat(59)}😀😀`);
    expect(Array.from(name!)).toHaveLength(60);
    expect(name!.endsWith("😀")).toBe(true);
  });
});

describe("drop messages", () => {
  it("puts in the first name, or leaves it out neatly", () => {
    const template = defaultDropMessage("The Eid Drop", "https://shop.pk/collections/eid-drop");
    expect(fillDropMessage(template, "Ayesha Khan")).toBe("Assalam o Alaikum Ayesha! The Eid Drop is live now 🎉\nhttps://shop.pk/collections/eid-drop");
    expect(fillDropMessage(template, null)).toBe("Assalam o Alaikum! The Eid Drop is live now 🎉\nhttps://shop.pk/collections/eid-drop");
    expect(fillDropMessage("Hi {name}, it's open", "  ")).toBe("Hi, it's open");
  });

  it("works without a site address", () => {
    expect(defaultDropMessage("The Eid Drop", null)).toBe("Assalam o Alaikum {name}! The Eid Drop is live now 🎉");
  });

  it("links to a WhatsApp chat with the text ready", () => {
    expect(whatsappLink("923001234567", "Hi & bye")).toBe("https://wa.me/923001234567?text=Hi%20%26%20bye");
  });
});

describe("signupsCsv", () => {
  const signup = (overrides: Partial<DropSignup>): DropSignup => ({
    id: "1",
    phone: "923001234567",
    phoneLabel: "0300 1234567",
    name: "Ayesha",
    createdAt: "2026-12-05T10:00:00Z",
    messagedAt: null,
    ...overrides,
  });

  it("writes a spreadsheet with both number formats", () => {
    const csv = signupsCsv([signup({}), signup({ id: "2", name: null, messagedAt: "2026-12-06T15:00:00Z" })], (iso) => iso.slice(0, 10));
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.slice(1).split("\r\n")).toEqual([
      "Name,WhatsApp,Phone,Signed up (Pakistan time),Messaged (Pakistan time)",
      "Ayesha,923001234567,0300 1234567,2026-12-05,",
      ",923001234567,0300 1234567,2026-12-05,2026-12-06",
      "",
    ]);
  });

  it("keeps a name from running as a formula or breaking the columns", () => {
    const csv = signupsCsv([signup({ name: '=HYPERLINK("x")' }), signup({ name: "Khan, Ayesha" })], () => "");
    const rows = csv.slice(1).split("\r\n");
    expect(rows[1]).toBe(`"'=HYPERLINK(""x"")",923001234567,0300 1234567,,`);
    expect(rows[2]).toBe(`"Khan, Ayesha",923001234567,0300 1234567,,`);
  });
});

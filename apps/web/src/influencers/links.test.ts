import { describe, expect, it } from "vitest";
import {
  codeFromName,
  commissionPkr,
  conversionLabel,
  influencerLink,
  isAutomatedVisit,
  isRepeatVisit,
  isValidCode,
  normalizeCode,
  parseInfluencerForm,
  parseRefCookie,
  percentLabel,
  refCookieValue,
  safeDestination,
  VISIT_WINDOW_MS,
} from "./links";

const ID = "0b7a3c1e-2f4d-4e5a-9b6c-7d8e9f0a1b2c";
const ORIGIN = "https://huzaifa.pk";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

describe("codes", () => {
  it("turns what the owner pastes into a code", () => {
    expect(normalizeCode("  @Ayesha_Khan.pk ")).toBe("ayesha-khan-pk");
    expect(normalizeCode("--Sana   Javed--")).toBe("sana-javed");
    expect(normalizeCode("@@")).toBe("");
  });

  it("makes a code from the name, cut at a word when it is long", () => {
    expect(codeFromName("Ayesha Khan")).toBe("ayesha-khan");
    expect(codeFromName("Zara Noor Abbas Siddiqui Official Page")).toBe("zara-noor-abbas-siddiqui");
    expect(codeFromName("عائشہ")).toBe("");
  });

  it("accepts only short lowercase codes with single dashes", () => {
    expect(isValidCode("ayesha")).toBe(true);
    expect(isValidCode("a")).toBe(false);
    expect(isValidCode("ayesha--khan")).toBe(false);
    expect(isValidCode("Ayesha")).toBe(false);
    expect(isValidCode("x".repeat(31))).toBe(false);
  });
});

describe("the visitor's cookie", () => {
  it("reads back what it wrote", () => {
    expect(parseRefCookie(refCookieValue({ influencerId: ID, countedAt: 1_700_000_000_000 }))).toEqual({ influencerId: ID, countedAt: 1_700_000_000_000 });
  });

  it("ignores a cookie that was tampered with", () => {
    expect(parseRefCookie("not-an-id.123")).toBeNull();
    expect(parseRefCookie("")).toBeNull();
    expect(parseRefCookie(`${ID}.soon`)).toEqual({ influencerId: ID, countedAt: 0 });
  });

  it("counts the same browser on the same link once per half hour", () => {
    const now = 1_700_000_000_000;
    const counted = { influencerId: ID, countedAt: now - 60_000 };
    expect(isRepeatVisit(counted, ID, now)).toBe(true);
    expect(isRepeatVisit({ ...counted, countedAt: now - VISIT_WINDOW_MS }, ID, now)).toBe(false);
    expect(isRepeatVisit(counted, "1b7a3c1e-2f4d-4e5a-9b6c-7d8e9f0a1b2c", now)).toBe(false);
    expect(isRepeatVisit({ influencerId: ID, countedAt: 0 }, ID, now)).toBe(false);
    expect(isRepeatVisit(null, ID, now)).toBe(false);
  });
});

describe("isAutomatedVisit", () => {
  const visit = (agent: string, extra: Record<string, string> = {}) => isAutomatedVisit("GET", new Headers({ "user-agent": agent, ...extra }));

  it("counts people, including those in Instagram's and TikTok's browsers", () => {
    expect(visit("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Instagram 309.0.0.40.113").automated).toBe(false);
    expect(visit("Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 musical_ly_2023").automated).toBe(false);
  });

  it("leaves out link previews, crawlers and scripts", () => {
    expect(visit("WhatsApp/2.23.20.0 A").automated).toBe(true);
    expect(visit("facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)").automated).toBe(true);
    expect(visit("Mozilla/5.0 (compatible; Googlebot/2.1)").automated).toBe(true);
    expect(visit("curl/8.4.0").automated).toBe(true);
    expect(visit("").automated).toBe(true);
    expect(isAutomatedVisit("HEAD", new Headers({ "user-agent": "Mozilla/5.0 Chrome/120.0" })).automated).toBe(true);
  });

  it("notices a prefetch", () => {
    expect(visit("Mozilla/5.0 Chrome/120.0", { "sec-purpose": "prefetch;prerender" }).prefetch).toBe(true);
    expect(visit("Mozilla/5.0 Chrome/120.0").prefetch).toBe(false);
  });
});

describe("safeDestination", () => {
  it("keeps pages of the store", () => {
    expect(safeDestination("/collections/eid-drop", ORIGIN)).toBe("/collections/eid-drop");
    expect(safeDestination("/shop?category=kurta#top", ORIGIN)).toBe("/shop?category=kurta#top");
    expect(safeDestination("https://huzaifa.pk/product/hz101-mar", ORIGIN)).toBe("/product/hz101-mar");
    expect(safeDestination(null, ORIGIN)).toBe("/");
  });

  it("never leads to another site or the admin", () => {
    expect(safeDestination("https://evil.example/x", ORIGIN)).toBe("/");
    expect(safeDestination("//evil.example/x", ORIGIN)).toBe("/");
    expect(safeDestination("/\\evil.example", ORIGIN)).toBe("/");
    expect(safeDestination("javascript:alert(1)", ORIGIN)).toBe("/");
    expect(safeDestination("/admin/orders", ORIGIN)).toBe("/");
    expect(safeDestination("/%2e%2e/ADMIN", ORIGIN)).toBe("/");
    expect(safeDestination("/r/someone-else", ORIGIN)).toBe("/");
    expect(safeDestination("/api/store/events", ORIGIN)).toBe("/");
  });

  it("drops another ref so the visitor isn't sent round in a loop", () => {
    expect(safeDestination("/shop?ref=other&sort=new", ORIGIN)).toBe("/shop?sort=new");
  });
});

describe("influencerLink", () => {
  it("is short for the front page and a ref link for any other page", () => {
    expect(influencerLink(ORIGIN, "ayesha")).toBe("https://huzaifa.pk/r/ayesha");
    expect(influencerLink(ORIGIN, "ayesha", "/collections/eid-drop")).toBe("https://huzaifa.pk/collections/eid-drop?ref=ayesha");
    expect(influencerLink(ORIGIN, "ayesha", "/shop?category=kurta#top")).toBe("https://huzaifa.pk/shop?category=kurta&ref=ayesha#top");
  });
});

describe("numbers", () => {
  it("works out commission on delivered sales only when there is a rate", () => {
    expect(commissionPkr(12_345, 10)).toBe(1_235);
    expect(commissionPkr(12_345, null)).toBeNull();
    expect(commissionPkr(0, 7.5)).toBe(0);
  });

  it("shows how many visits turned into orders", () => {
    expect(conversionLabel(3, 200)).toBe("1.5%");
    expect(conversionLabel(30, 200)).toBe("15%");
    expect(conversionLabel(0, 200)).toBe("0%");
    expect(conversionLabel(2, 0)).toBeNull();
  });

  it("writes rates without trailing zeros", () => {
    expect(percentLabel(10)).toBe("10%");
    expect(percentLabel(7.5)).toBe("7.5%");
    expect(percentLabel(12.25)).toBe("12.25%");
  });
});

describe("parseInfluencerForm", () => {
  it("makes the code from the name when none is typed", () => {
    expect(parseInfluencerForm(form({ name: " Ayesha Khan ", code: "", note: " @ayesha.k ", commission: "10%" }))).toEqual({
      ok: true,
      value: { name: "Ayesha Khan", code: "ayesha-khan", note: "@ayesha.k", commissionPercent: 10 },
    });
  });

  it("tidies a pasted handle into a code", () => {
    const parsed = parseInfluencerForm(form({ name: "Sana", code: "@Sana_Styles" }));
    expect(parsed.ok && parsed.value.code).toBe("sana-styles");
  });

  it("treats no commission or zero as none", () => {
    const none = parseInfluencerForm(form({ name: "Sana", commission: "" }));
    const zero = parseInfluencerForm(form({ name: "Sana", commission: "0" }));
    const tiny = parseInfluencerForm(form({ name: "Sana", commission: "0.001" }));
    expect([none, zero, tiny].map((result) => result.ok && result.value.commissionPercent)).toEqual([null, null, null]);
  });

  it("explains what is wrong", () => {
    expect(parseInfluencerForm(form({ name: "" }))).toEqual({ ok: false, error: "Add their name." });
    expect(parseInfluencerForm(form({ name: "عائشہ" }))).toEqual({ ok: false, error: "Add a code using English letters and digits, for example ayesha." });
    expect(parseInfluencerForm(form({ name: "Sana", code: "s" }))).toEqual({ ok: false, error: "Make the code at least 2 characters long." });
    expect(parseInfluencerForm(form({ name: "Sana", commission: "150" }))).toEqual({ ok: false, error: "Commission is a percentage between 0 and 100." });
    expect(parseInfluencerForm(form({ name: "Sana", commission: "ten" }))).toEqual({ ok: false, error: "Commission is a percentage between 0 and 100." });
  });
});

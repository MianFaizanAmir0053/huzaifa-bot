import { describe, expect, it } from "vitest";
import { excerpt, fromKarachiInput, isLandingImagePathFor, pageItems, pageState, paragraphs, parseLandingForm, slugify, toKarachiInput } from "./pages";

const ID_A = "0b6c1f1e-6f5a-4a8e-9a43-0f1d2b9c7a01";
const ID_B = "0b6c1f1e-6f5a-4a8e-9a43-0f1d2b9c7a02";
const ID_C = "0b6c1f1e-6f5a-4a8e-9a43-0f1d2b9c7a03";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

describe("slugify", () => {
  it("makes a readable address from a title", () => {
    expect(slugify("Eid Collection '27 — Lawn & Silk!")).toBe("eid-collection-27-lawn-and-silk");
    expect(slugify("  Women’s Winter   Edit ")).toBe("womens-winter-edit");
    expect(slugify("Café Prêt")).toBe("cafe-pret");
  });

  it("is empty when no Latin letters are left", () => {
    expect(slugify("عید کلیکشن")).toBe("");
  });

  it("cuts long titles at a word break", () => {
    const slug = slugify("The complete summer lawn collection with embroidered chiffon dupattas and printed trousers");
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith("-")).toBe(false);
    expect("the-complete-summer-lawn-collection-with-embroidered-chiffon".startsWith(slug)).toBe(true);
  });
});

describe("pageState", () => {
  const now = Date.parse("2027-03-01T12:00:00Z");
  it("is a draft without a publish time, scheduled before it and live after", () => {
    expect(pageState({ publishedAt: null }, now)).toBe("draft");
    expect(pageState({ publishedAt: "2027-03-02T00:00:00Z" }, now)).toBe("scheduled");
    expect(pageState({ publishedAt: "2027-03-01T12:00:00Z" }, now)).toBe("live");
  });
});

describe("Pakistan time for the schedule field", () => {
  it("round-trips through the input format", () => {
    expect(toKarachiInput("2027-03-30T16:00:00.000Z")).toBe("2027-03-30T21:00");
    expect(fromKarachiInput("2027-03-30T21:00")?.toISOString()).toBe("2027-03-30T16:00:00.000Z");
  });

  it("rejects anything else", () => {
    expect(fromKarachiInput("")).toBeNull();
    expect(fromKarachiInput("30/03/2027 21:00")).toBeNull();
  });
});

describe("pageItems", () => {
  const items = [
    { id: ID_A, stock: 0 },
    { id: ID_B, stock: 3 },
    { id: ID_C, stock: 1 },
  ];
  it("keeps the chosen order, moves sold-out pieces last and drops what isn't for sale", () => {
    const shown = pageItems([ID_A, "gone", ID_C, ID_B, ID_C], items, (item) => item.stock > 0);
    expect(shown.map((item) => item.id)).toEqual([ID_C, ID_B, ID_A]);
  });
});

describe("text helpers", () => {
  it("splits paragraphs on blank lines", () => {
    expect(paragraphs("First line\nsame paragraph\n\n  Second  \n\n\n")).toEqual(["First line\nsame paragraph", "Second"]);
  });

  it("summarises at a word", () => {
    expect(excerpt("Short text.")).toBe("Short text.");
    const long = excerpt("Block printed lawn in indigo and madder, cut for summer days and long evenings, ".repeat(4), 80);
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long.endsWith("…")).toBe(true);
  });

  it("accepts only this page's cover photos", () => {
    expect(isLandingImagePathFor(ID_A, `landing/${ID_A}/${ID_B}.webp`)).toBe(true);
    expect(isLandingImagePathFor(ID_A, `landing/${ID_B}/${ID_C}.webp`)).toBe(false);
    expect(isLandingImagePathFor(ID_A, `landing/${ID_A}/../x.webp`)).toBe(false);
    expect(isLandingImagePathFor(ID_A, `products/${ID_A}/${ID_B}.jpg`)).toBe(false);
  });
});

describe("parseLandingForm", () => {
  const now = Date.parse("2027-03-01T12:00:00Z");
  const base = { title: "Eid Edit", slug: "", eyebrow: "Eid 2027", intro: "Hello", seoDescription: "", publishMode: "draft", productIds: JSON.stringify([ID_A, ID_B, ID_A]) };

  it("fills the address from the title and removes repeated products", () => {
    const parsed = parseLandingForm(form(base), { now });
    expect(parsed).toEqual({
      ok: true,
      value: { title: "Eid Edit", slug: "eid-edit", eyebrow: "Eid 2027", intro: "Hello", seoDescription: "", featured: false, isDrop: false, productIds: [ID_A, ID_B], publishedAt: null },
    });
  });

  it("asks for an address when the title has no Latin letters", () => {
    const parsed = parseLandingForm(form({ ...base, title: "عید" }), { now });
    expect(parsed.ok).toBe(false);
  });

  it("rejects a bad address and a broken product list", () => {
    expect(parseLandingForm(form({ ...base, slug: "eid edit!" }), { now }).ok).toBe(false);
    expect(parseLandingForm(form({ ...base, productIds: "[1,2]" }), { now }).ok).toBe(false);
    expect(parseLandingForm(form({ ...base, productIds: "{" }), { now }).ok).toBe(false);
  });

  it("goes live now, but keeps the first publish time of a page that is already live", () => {
    const fresh = parseLandingForm(form({ ...base, publishMode: "live" }), { now });
    expect(fresh.ok && fresh.value.publishedAt?.getTime()).toBe(now);
    const kept = parseLandingForm(form({ ...base, publishMode: "live" }), { now, currentPublishedAt: "2027-02-01T00:00:00Z" });
    expect(kept.ok && kept.value.publishedAt?.toISOString()).toBe("2027-02-01T00:00:00.000Z");
    // A page that was only scheduled goes live now when switched to "Live now".
    const early = parseLandingForm(form({ ...base, publishMode: "live" }), { now, currentPublishedAt: "2027-04-01T00:00:00Z" });
    expect(early.ok && early.value.publishedAt?.getTime()).toBe(now);
  });

  it("schedules in Pakistan time and refuses times in the past", () => {
    const scheduled = parseLandingForm(form({ ...base, publishMode: "scheduled", publishAt: "2027-03-30T21:00" }), { now });
    expect(scheduled.ok && scheduled.value.publishedAt?.toISOString()).toBe("2027-03-30T16:00:00.000Z");
    expect(parseLandingForm(form({ ...base, publishMode: "scheduled", publishAt: "2027-02-01T10:00" }), { now }).ok).toBe(false);
    expect(parseLandingForm(form({ ...base, publishMode: "scheduled", publishAt: "" }), { now }).ok).toBe(false);
  });

  it("reads the featured switch", () => {
    const parsed = parseLandingForm(form({ ...base, featured: "on" }), { now });
    expect(parsed.ok && parsed.value.featured).toBe(true);
  });

  it("reads the drop switch", () => {
    const parsed = parseLandingForm(form({ ...base, isDrop: "on" }), { now });
    expect(parsed.ok && parsed.value.isDrop).toBe(true);
  });
});

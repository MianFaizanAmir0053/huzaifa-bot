import { describe, expect, it } from "vitest";
import { LOOKS, type Look } from "../catalog/looks";
import { fromReason, inTheirWords, PARTS, readUnanswered, together } from "./record";

describe("the questions of a turn", () => {
  it("have a part of a piece for every look", () => {
    const known = Object.values(PARTS).flat() as Look[];
    expect([...known].sort()).toEqual((Object.keys(LOOKS) as Look[]).sort());
  });

  it("name each topic once, with all its pieces and wishes", () => {
    expect(together([{ topic: "neck", want: "collar", skus: ["A"] }, { topic: "fabric", skus: ["A"] }, { topic: "neck", want: "round neck", skus: ["B", "A"] }])).toEqual([
      { topic: "neck", want: "collar or round neck", skus: ["A", "B"] },
      { topic: "fabric", skus: ["A"] },
    ]);
  });

  it("leave out what can't be read, never the rest", () => {
    expect(readUnanswered([{ topic: "neck", skus: ["A"] }, { topic: "moon" }, null, { topic: "other", want: "Asks" }])).toEqual([{ topic: "neck", skus: ["A"] }, { topic: "other", want: "Asks", skus: [] }]);
    expect(readUnanswered(undefined)).toEqual([]);
    expect(readUnanswered({ topic: "neck" })).toEqual([]);
  });
});

describe("a request for the team", () => {
  it("is a question only when it asks something that one answer settles", () => {
    expect(inTheirWords("Asks whether the jacket is waterproof")).toEqual([{ topic: "other", want: "Asks whether the jacket is waterproof", skus: [] }]);
    for (const reason of ["Wants to order: Norda Sweatshirt", "Asks about their order (AI unavailable)", "Asks where the parcel is", "Customer asked for a person", "Asks for a call back", "Asks whether the payment arrived", ""]) expect(inTheirWords(reason)).toEqual([]);
  });

  it("keeps no phone or account number", () => {
    expect(inTheirWords("Asks if 0300 0000000 is the shop's number")[0]?.want).toBe("Asks if … is the shop's number");
  });

  it("names the shop's topics that weren't filled in", () => {
    expect(fromReason("Asks about delivery and returns (not filled in under Shop info)")).toEqual([{ topic: "delivery", skus: [] }, { topic: "returns", skus: [] }]);
  });
});

import { describe, expect, it } from "vitest";
import { addLooks, looksSaid, noLooks, readLooks, stateIn, wordsSaid } from "./looks";
import { tokenize } from "./vocabulary";

const asked = (text: string, byShop = false) => [...readLooks(tokenize(text), byShop).values()].map(({ look, not }) => `${not ? "no " : ""}${look}`);

describe("neck, sleeves, zip and fit", () => {
  it.each([
    ["collar wali shirt", ["collar"]],
    ["gol gala full bazu", ["roundneck", "fullsleeves"]],
    ["Round Neck", ["roundneck"]],
    ["half zipper", ["halfzip"]],
    ["گول گلے والی", ["roundneck"]],
    ["black jeans", []],
  ])("reads %j", (text, looks) => expect(asked(text)).toEqual(looks));

  it.each([
    ["no collar", ["no collar"]],
    ["collar ke baghair", ["no collar"]],
    ["collar wali nahi chahiye", ["no collar"]],
    // A question, which still asks for one.
    ["collar wali nahi hai?", ["collar"]],
  ])("knows what they don't want: %j", (text, looks) => expect(asked(text)).toEqual(looks));

  it("reads what the shop writes as a statement", () => {
    expect(asked("collar nahi", true)).toEqual(["no collar"]);
    const said = looksSaid("Fleece, round neck and full sleeves. No hood");
    expect([...said.has]).toEqual(["roundneck", "fullsleeves"]);
    expect([...said.hasNot]).toEqual(["hood"]);
  });

  it("says yes, no or not written down", () => {
    const looks = looksSaid("round neck");
    expect(stateIn(looks, "roundneck")).toBe(true);
    // A round neck has no collar.
    expect(stateIn(looks, "collar")).toBe(false);
    expect(stateIn(looks, "fullsleeves")).toBeUndefined();
  });

  it("keeps the better source when two disagree", () => {
    const known = addLooks(noLooks(), looksSaid("V neck"));
    expect([...addLooks(known, looksSaid("round neck, full sleeves")).has]).toEqual(["vneck", "fullsleeves"]);
  });

  it("takes no fabric from what a piece is not, or goes with", () => {
    expect(wordsSaid("Fleece, not cotton")).toEqual(["fleece"]);
    expect(wordsSaid("soft cotton, good with denim")).toEqual(["soft", "cotton", "good"]);
  });
});

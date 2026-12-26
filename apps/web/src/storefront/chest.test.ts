import { describe, expect, it } from "vitest";
import { rowForChest, typedChest } from "./chest";

describe("the chest a customer enters", () => {
  it.each([
    ["42", { inches: 42 }], [" 42.5 in", { inches: 42.5 }], ["42,5", { inches: 42.5 }], ['42"', { inches: 42 }], ["42 inches", { inches: 42 }], ["۴۲", { inches: 42 }],
    // Nobody measures 104 inches.
    ["104", { inches: 41, cm: 104 }], ["104 cm", { inches: 41, cm: 104 }], ["58cm", { inches: 23, cm: 58 }],
    ["", undefined], ["4", undefined], ["12", undefined], ["400", undefined], ["L", undefined], ["42 44", undefined], ["about 42", undefined],
  ])("reads %j", (typed, chest) => {
    expect(typedChest(typed)).toEqual(chest);
  });

  it("has its row in the chart: between two sizes the larger one, none outside it", () => {
    const rows = [{ size: "S", min: 35, max: 37 }, { size: "M", min: 38, max: 40 }];
    expect([32, 33, 35, 37, 37.5, 40, 41].map((chest) => rowForChest(rows, chest)?.size)).toEqual([undefined, "S", "S", "S", "M", "M", undefined]);
    expect(rowForChest([], 38)).toBeUndefined();
  });
});

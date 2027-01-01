import { describe, expect, it } from "vitest";
import { notedIn, sizesOf } from "./last-piece";

const size = (normalizedSize: string, stockQty: number) => ({ normalizedSize, stockQty });

describe("the sizes of a product", () => {
  it("are without the empty place beside a size that is known", () => {
    expect(sizesOf([size("ASKUS", 0), size("L", 1)])).toEqual([size("L", 1)]);
    expect(sizesOf([size("ASKUS", 0), size("L", 0)])).toEqual([size("L", 0)]);
    expect(sizesOf([{ normalized_size: "L", stock_qty: 1 }, { normalized_size: "ASKUS", stock_qty: 0 }])).toEqual([{ normalized_size: "L", stock_qty: 1 }]);
  });

  it("are all there otherwise", () => {
    for (const sizes of [[size("ASKUS", 0)], [size("ASKUS", 3)], [size("ASKUS", 2), size("L", 1)], [size("M", 0), size("L", 1)], []]) expect(sizesOf(sizes)).toEqual(sizes);
  });
});

describe("the size that was noted for a last piece", () => {
  const row = (normalized_size: string, stock_qty: number, variant_sku: string | null = null) => ({ normalized_size, stock_qty, variant_sku });

  it("is the one beside the empty place, also when the piece is sold", () => {
    for (const left of [1, 0]) expect(notedIn([row("L", left), row("ASKUS", 0, "10400")])).toEqual({ unknown: row("ASKUS", 0, "10400"), noted: row("L", left) });
  });

  it("isn't one that the shop typed in itself", () => {
    const own = [
      [row("ASKUS", 1)],
      [row("L", 1)],
      [row("M", 0), row("L", 1)],
      [row("ASKUS", 0), row("M", 0), row("L", 1)],
      [row("ASKUS", 2), row("L", 1)],
      [row("ASKUS", 0), row("L", 2)],
      [row("ASKUS", 0), row("L", 1, "10400-L")],
      [],
    ];
    for (const rows of own) expect(notedIn(rows), JSON.stringify(rows)).toBeNull();
  });
});

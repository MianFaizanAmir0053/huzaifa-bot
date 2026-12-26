import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { UNDO_MS, addPhoto, undoPhotos } from "./store";
import { PhotoError } from "./types";

type Row = Record<string, unknown> & { id: string };

// Just enough of Supabase: two tables with eq/in filters, and a bucket that remembers its files.
function fakeShop(products: Row[], images: Row[]) {
  const tables: Record<string, Row[]> = { products, product_images: images };
  const files = new Set(images.map((image) => String(image.storage_path)));
  let next = 1;
  const from = (table: string) => {
    let work: (rows: Row[]) => Row[] = (rows) => rows;
    const tests: ((row: Row) => boolean)[] = [];
    const run = () => ({ data: work(tables[table]!.filter((row) => tests.every((test) => test(row)))), error: null });
    const query = {
      select: () => query,
      order: () => query,
      returns: () => query,
      eq: (column: string, value: unknown) => (tests.push((row) => row[column] === value), query),
      in: (column: string, values: unknown[]) => (tests.push((row) => values.includes(row[column])), query),
      insert: (added: Record<string, unknown> | Record<string, unknown>[]) => {
        const rows = [added].flat().map((row) => ({ id: `new-${next++}`, created_at: new Date().toISOString(), ...row }));
        tables[table]!.push(...rows);
        work = () => rows;
        return query;
      },
      update: (change: Record<string, unknown>) => ((work = (rows) => rows.map((row) => Object.assign(row, change))), query),
      delete: () => ((work = (rows) => ((tables[table] = tables[table]!.filter((row) => !rows.includes(row))), rows)), query),
      maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
      single: async () => ({ data: run().data[0], error: null }),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(run()).then(resolve),
    };
    return query;
  };
  const storage = {
    from: () => ({
      upload: async (path: string) => (files.add(path), { error: null }),
      remove: async (paths: string[]) => (paths.forEach((path) => files.delete(path)), { error: null }),
    }),
  };
  return { client: { from, storage } as unknown as SupabaseClient, images: () => tables.product_images!, files };
}

const PHOTOS = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((shade) => sharp({ create: { width: 8, height: 8, channels: 3, background: { r: shade * 16, g: 0, b: 0 } } }).jpeg().toBuffer()));
const jpeg = (shade: number): Uint8Array => PHOTOS[shade]!;
const sample = () => ({ id: "s1", product_id: "p1", storage_path: "products/p1/sample.jpg", sort_order: 0, created_at: "2026-12-23T00:00:00Z", ai_attributes: { sample: true } });

describe("workers' photos", () => {
  let shop: ReturnType<typeof fakeShop>;
  beforeEach(() => {
    shop = fakeShop([{ id: "p1", status: "active" }, { id: "p2", status: "archived" }], [sample()]);
  });

  it("replaces the sample picture with the first real photo, and keeps the next ones after it", async () => {
    const front = await addPhoto(shop.client, "p1", jpeg(1));
    const back = await addPhoto(shop.client, "p1", jpeg(2));
    expect(shop.images().map((image) => image.id)).toEqual([front.imageId, back.imageId]);
    expect(Number(shop.images()[1]!.sort_order)).toBeGreaterThan(Number(shop.images()[0]!.sort_order));
  });

  it("doesn't add the same photo twice", async () => {
    const first = await addPhoto(shop.client, "p1", jpeg(1));
    expect(await addPhoto(shop.client, "p1", jpeg(1))).toEqual({ imageId: first.imageId, added: false });
    expect(shop.images()).toHaveLength(1);
  });

  it("refuses files that aren't photos and products that aren't in the shop", async () => {
    await expect(addPhoto(shop.client, "p1", new TextEncoder().encode("<html>"))).rejects.toBeInstanceOf(PhotoError);
    await expect(addPhoto(shop.client, "p2", jpeg(1))).rejects.toBeInstanceOf(PhotoError);
    expect(shop.images()).toHaveLength(1);
  });

  it("puts the sample back when every photo is undone, together or one by one", async () => {
    const front = await addPhoto(shop.client, "p1", jpeg(1));
    const back = await addPhoto(shop.client, "p1", jpeg(2));
    await undoPhotos(shop.client, "p1", [front.imageId]);
    expect(shop.images().map((image) => image.id)).toEqual([back.imageId]);
    await undoPhotos(shop.client, "p1", [back.imageId]);
    expect(shop.images()).toMatchObject([{ storage_path: "products/p1/sample.jpg", ai_attributes: { sample: true } }]);
    expect([...shop.files]).toEqual(["products/p1/sample.jpg"]);
  });

  it("only undoes the workers' own photos, and only within the hour", async () => {
    shop = fakeShop([{ id: "p1", status: "active" }], [{ ...sample(), id: "owner", ai_attributes: {} }]);
    await expect(undoPhotos(shop.client, "p1", ["owner"])).rejects.toBeInstanceOf(PhotoError);
    const added = await addPhoto(shop.client, "p1", jpeg(1));
    await expect(undoPhotos(shop.client, "p1", [added.imageId], Date.now() + UNDO_MS + 1_000)).rejects.toBeInstanceOf(PhotoError);
    expect(shop.images()).toHaveLength(2);
  });
});

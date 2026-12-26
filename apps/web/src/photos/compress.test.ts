import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { PHOTO_MAX_SIDE, PHOTO_TARGET_BYTES, compressPhoto } from "./compress";
import { PhotoError } from "./types";

// Coarse noise, blown up: as hard to compress as a busy print.
const busy = (width: number, height: number) => {
  const [w, h] = [Math.round(width / 4), Math.round(height / 4)];
  let seed = 7;
  const pixels = Buffer.from(Array.from({ length: w * h * 3 }, () => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) >> 23));
  return sharp(pixels, { raw: { width: w, height: h, channels: 3 } }).resize(width, height, { kernel: "cubic" });
};

describe("compressPhoto", () => {
  it("makes a big phone photo small, upright, and without the camera's details", async () => {
    const original = await busy(2400, 1600).jpeg({ quality: 95 }).withExif({ IFD0: { Model: "Phone" } }).withMetadata({ orientation: 6 }).toBuffer();
    const { bytes, mimeType } = await compressPhoto(original);
    const after = await sharp(bytes).metadata();
    expect(mimeType).toBe("image/jpeg");
    expect(after.height).toBeGreaterThan(after.width);
    expect(after.height).toBeLessThanOrEqual(PHOTO_MAX_SIDE);
    expect(after.exif).toBeUndefined();
    expect(bytes.length).toBeLessThan(original.length / 5);
    // Making and shrinking a real-sized photo takes seconds on a busy computer.
  }, 20_000);

  it("turns a see-through PNG into a JPEG on white", async () => {
    const png = await sharp({ create: { width: 300, height: 200, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    const { bytes } = await compressPhoto(png);
    const { data, info } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height, data[0]! > 250]).toEqual([300, 200, true]);
  });

  it("leaves a photo that is small already as it is, so doing it twice changes nothing", async () => {
    const once = await compressPhoto(await sharp({ create: { width: 2000, height: 2000, channels: 3, background: "#a33" } }).png().toBuffer());
    const twice = await compressPhoto(once.bytes);
    expect(once.bytes.length).toBeLessThan(PHOTO_TARGET_BYTES);
    expect(twice.bytes.equals(once.bytes)).toBe(true);
  });

  it("refuses what isn't a photo, or is a broken one", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(compressPhoto(Buffer.from("<svg/>"))).rejects.toThrow(PhotoError);
    await expect(compressPhoto(Uint8Array.from([0xff, 0xd8, 0xff, 1]))).rejects.toThrow(PhotoError);
    quiet.mockRestore();
  });
});

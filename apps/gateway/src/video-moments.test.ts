import type { ChildProcess } from "node:child_process";
import { afterEach, expect, it, vi } from "vitest";
import { killBrowser } from "./kill-browser.js";
import { videoMoments } from "./video-moments.js";

vi.mock("./kill-browser.js", () => ({ killBrowser: vi.fn(async () => undefined) }));

const clip = { mimeType: "video/mp4", dataBase64: "AAAA" };

// A stand-in for the browser that reads the videos: `read` answers for its page.
function standIn(read: () => Promise<string>) {
  const browsers = { open: 0, most: 0, started: 0 };
  const process = {} as ChildProcess;
  const launch = async () => {
    browsers.started += 1;
    browsers.open += 1;
    browsers.most = Math.max(browsers.most, browsers.open);
    return {
      newPage: async () => ({ evaluate: (async (script: unknown) => (typeof script === "string" ? undefined : read())) as never }),
      close: async () => void (browsers.open -= 1),
      process: () => process,
    };
  };
  return { browsers, process, puppeteer: () => ({ launch }) };
}

afterEach(() => {
  vi.useRealTimers();
  vi.mocked(killBrowser).mockClear();
});

it("makes one picture of a video, in a browser that is gone afterwards", async () => {
  const { browsers, process, puppeteer } = standIn(async () => "data:image/jpeg;base64,bW9tZW50cw==");
  expect(await videoMoments(clip, undefined, puppeteer)).toEqual({ mimeType: "image/jpeg", dataBase64: "bW9tZW50cw==" });
  expect(browsers.open).toBe(0);
  expect(killBrowser).toHaveBeenCalledWith(process);
});

it("reads one video at a time, also after one that can't be played", async () => {
  let videos = 0;
  const { browsers, puppeteer } = standIn(async () => {
    videos += 1;
    if (videos === 1) throw new Error("this video can't be played");
    return "data:image/jpeg;base64,bW9tZW50cw==";
  });
  const read = await Promise.allSettled([1, 2, 3].map(() => videoMoments(clip, undefined, puppeteer)));
  expect(read.map(({ status }) => status)).toEqual(["rejected", "fulfilled", "fulfilled"]);
  expect(browsers).toEqual({ open: 0, most: 1, started: 3 });
});

it("gives up on a video that hangs, and ends its browser", async () => {
  vi.useFakeTimers();
  const { browsers, puppeteer } = standIn(() => new Promise(() => {}));
  const read = expect(videoMoments(clip, undefined, puppeteer)).rejects.toThrow("took too long");
  await vi.advanceTimersByTimeAsync(25_000);
  await read;
  expect(browsers.open).toBe(0);
  expect(killBrowser).toHaveBeenCalledOnce();
});

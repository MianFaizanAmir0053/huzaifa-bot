import type { ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { killBrowser } from "./kill-browser.js";
import type { GatewayMedia } from "./transport.js";

// A customer's video as one picture: a few of its moments side by side, in order. The brain reads it like a photo, so
// a clip of a jacket is answered the way a screenshot of it is. Nothing of the video itself is kept.

// The parts of Puppeteer used here. It is the copy whatsapp-web.js brings along, with the browser it was installed with.
type Page = { evaluate(script: string): Promise<unknown>; evaluate<T>(run: (...args: string[]) => T, ...args: string[]): Promise<Awaited<T>> };
type Browser = { newPage(): Promise<Page>; close(): Promise<void>; process(): ChildProcess | null };
type Puppeteer = { launch(options: { headless: boolean; executablePath?: string; args: string[]; timeout: number }): Promise<Browser> };

const LAUNCH_TIMEOUT_MS = 20_000;
const READ_TIMEOUT_MS = 25_000;
const CLOSE_TIMEOUT_MS = 5_000;
// Chrome refuses to start with its sandbox in most containers (the container is the fence there). Everywhere else it
// stays on: the file comes from a stranger.
const ARGS = ["--disable-gpu", "--mute-audio", "--disable-dev-shm-usage", ...(process.platform === "linux" ? ["--no-sandbox"] : [])];

// Runs in the page, as written here (untouched by the TypeScript build).
const PAGE_SCRIPT = `window.moments = async (url) => {
  const video = document.createElement("video");
  const next = (event) => new Promise((resolve, reject) => {
    video.addEventListener(event, resolve, { once: true });
    video.addEventListener("error", () => reject(new Error("this video can't be played")), { once: true });
  });
  video.muted = true;
  video.preload = "auto";
  const loaded = next("loadeddata");
  video.src = URL.createObjectURL(await (await fetch(url)).blob());
  await loaded;
  const { videoWidth: width, videoHeight: height } = video;
  if (!width || !height) throw new Error("no picture in this video");
  const length = Number.isFinite(video.duration) ? video.duration : 0;
  const count = Math.min(6, Math.max(1, Math.ceil(length / 1.5)));
  // The columns that show each moment largest.
  const longestSide = (columns) => Math.max(columns * width, Math.ceil(count / columns) * height);
  const columns = Array.from({ length: count }, (_, index) => index + 1).sort((a, b) => longestSide(a) - longestSide(b))[0];
  const rows = Math.ceil(count / columns);
  const gap = 12;
  const scale = Math.min(1, 1800 / Math.max(columns * width, rows * height));
  const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
  const canvas = document.createElement("canvas");
  canvas.width = columns * w + (columns - 1) * gap;
  canvas.height = rows * h + (rows - 1) * gap;
  const pen = canvas.getContext("2d");
  pen.fillStyle = "white";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  for (let index = 0; index < count; index += 1) {
    if (length) {
      const there = next("seeked");
      video.currentTime = (length * (index + 0.5)) / count;
      await there;
    }
    pen.drawImage(video, (index % columns) * (w + gap), Math.floor(index / columns) * (h + gap), w, h);
  }
  return canvas.toDataURL("image/jpeg", 0.85);
};`;

// One at a time: each takes a browser of its own for a few seconds.
let queue: Promise<unknown> = Promise.resolve();
export function videoMoments(video: GatewayMedia, chromiumPath?: string, puppeteer = installedPuppeteer): Promise<GatewayMedia> {
  const picture = queue.then(() => readMoments(video, chromiumPath, puppeteer()));
  queue = picture.catch(() => undefined);
  return picture;
}

// Not in the browser that holds the WhatsApp login: a broken or hostile file must not be able to take that one down.
async function readMoments(video: GatewayMedia, chromiumPath: string | undefined, puppeteer: Puppeteer): Promise<GatewayMedia> {
  const browser = await puppeteer.launch({ headless: true, executablePath: chromiumPath, args: ARGS, timeout: LAUNCH_TIMEOUT_MS });
  try {
    const type = /^video\/[\w.+-]+/i.exec(video.mimeType)?.[0] ?? "video/mp4";
    const read = async () => {
      const page = await browser.newPage();
      await page.evaluate(PAGE_SCRIPT);
      return page.evaluate((url) => (globalThis as unknown as { moments(url: string): Promise<string> }).moments(url), `data:${type};base64,${video.dataBase64}`);
    };
    const picture = await within(READ_TIMEOUT_MS, read(), "Reading the video took too long");
    return { mimeType: "image/jpeg", dataBase64: picture.slice(picture.indexOf(",") + 1) };
  } finally {
    await within(CLOSE_TIMEOUT_MS, browser.close(), "").catch(() => undefined);
    const left = browser.process();
    if (left) await killBrowser(left);
  }
}

function installedPuppeteer(): Puppeteer {
  const fromHere = createRequire(import.meta.url);
  return createRequire(fromHere.resolve("whatsapp-web.js"))("puppeteer") as Puppeteer;
}

function within<T>(ms: number, task: Promise<T>, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  // Left running after a timeout, it fails once the browser is gone; nobody waits for that.
  task.catch(() => undefined);
  return Promise.race([task, late]).finally(() => clearTimeout(timer));
}

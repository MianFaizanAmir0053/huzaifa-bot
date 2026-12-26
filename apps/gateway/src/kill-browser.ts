import { execFile, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";

const GIVE_UP_AFTER_MS = 10_000;

// Ends a browser that doesn't close by itself, with all its helper processes, and waits until it's gone. Ending only
// the main process isn't enough: a helper left behind (one that was asleep with the computer, say) goes on writing to
// the session folder next to the new browser, and what WhatsApp stored there for the login gets lost.
export async function killBrowser(browser: ChildProcess): Promise<void> {
  if (!browser.pid || browser.exitCode !== null || browser.signalCode !== null) return;
  const gone = new Promise<void>((resolve) => browser.once("exit", () => resolve()));
  if (process.platform === "win32") {
    await promisify(execFile)("taskkill", ["/pid", String(browser.pid), "/T", "/F"], { windowsHide: true, timeout: GIVE_UP_AFTER_MS }).catch(() => browser.kill("SIGKILL"));
  } else {
    try {
      // Puppeteer starts the browser as the head of a process group of its own.
      process.kill(-browser.pid, "SIGKILL");
    } catch {
      browser.kill("SIGKILL");
    }
  }
  await Promise.race([gone, new Promise((resolve) => setTimeout(resolve, GIVE_UP_AFTER_MS).unref())]);
}

import { spawn } from "node:child_process";
import { once } from "node:events";
import { expect, it, vi } from "vitest";
import { killBrowser } from "./kill-browser.js";

const running = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

it("ends a browser together with its helper processes", async () => {
  const helper = "setInterval(() => {}, 1000)";
  const main = `const { spawn } = require("node:child_process"); console.log(spawn(process.execPath, ["-e", ${JSON.stringify(helper)}], { stdio: "ignore" }).pid); ${helper}`;
  const browser = spawn(process.execPath, ["-e", main], { stdio: ["ignore", "pipe", "ignore"], detached: process.platform !== "win32", windowsHide: true });
  const [line] = (await once(browser.stdout, "data")) as [Buffer];
  const helperPid = Number(line.toString());
  expect([running(browser.pid!), running(helperPid)]).toEqual([true, true]);

  await killBrowser(browser);
  expect(browser.exitCode !== null || browser.signalCode !== null).toBe(true);
  await vi.waitFor(() => expect(running(helperPid)).toBe(false), 3_000);
  // One that has ended already is left alone, whoever has its number now.
  const kill = vi.spyOn(browser, "kill");
  await killBrowser(browser);
  expect(kill).not.toHaveBeenCalled();
});

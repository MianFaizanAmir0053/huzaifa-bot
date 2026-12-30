import { readlinkSync, unlinkSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";

// Chromium marks the folder it works in with links that name its computer and process. A container that is replaced
// may get no time to take them away, and the next one has another name: Chromium then takes the folder for one in use
// on another computer and refuses to start, again and again. The volume belongs to one container at a time, so what
// another one left is a leftover. A mark of this computer stays: Chromium checks by itself whether that process runs.
const MARKS = ["SingletonLock", "SingletonCookie", "SingletonSocket"];

type System = { readlink: (path: string) => string; unlink: (path: string) => void; computer: string };
const HERE: System = { readlink: (path) => readlinkSync(path), unlink: unlinkSync, computer: hostname() };

// Returns the name of the computer that had left its mark, if any.
export function clearLeftoverLock(profile: string, { readlink, unlink, computer }: System = HERE): string | null {
  let mark: string;
  try {
    mark = readlink(join(profile, "SingletonLock"));
  } catch {
    // No mark. Windows has none at all: there a folder is free once its browser has ended.
    return null;
  }
  const owner = mark.replace(/-\d+$/, "");
  if (owner === computer) return null;
  for (const name of MARKS) {
    try {
      unlink(join(profile, name));
    } catch {
      // This one wasn't there.
    }
  }
  return owner;
}

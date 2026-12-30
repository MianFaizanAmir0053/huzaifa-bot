import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { clearLeftoverLock } from "./profile-lock.js";

// Links need special rights on Windows, so the folder is a list here: file name -> what the link says.
function folder(links: Record<string, string>) {
  const at = (path: string) => {
    const name = Object.keys(links).find((one) => join("profile", one) === path);
    if (!name) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    return name;
  };
  return { links, readlink: (path: string) => links[at(path)]!, unlink: (path: string) => void delete links[at(path)] };
}

describe("the mark Chromium leaves on its folder", () => {
  it("is taken away when another container left it", () => {
    const files = folder({ SingletonLock: "0a1b2c3d4e5f-14", SingletonCookie: "1234567890", SingletonSocket: "/tmp/org.chromium.Chromium.x/SingletonSocket", Default: "" });
    expect(clearLeftoverLock("profile", { ...files, computer: "9f8e7d6c5b4a" })).toBe("0a1b2c3d4e5f");
    expect(Object.keys(files.links)).toEqual(["Default"]);
    // Nothing is left to take away.
    expect(clearLeftoverLock("profile", { ...files, computer: "9f8e7d6c5b4a" })).toBeNull();
  });

  it("goes also when only the lock is there, and with a name that has dashes", () => {
    const files = folder({ SingletonLock: "my-old-server-2-3051" });
    expect(clearLeftoverLock("profile", { ...files, computer: "my-new-server" })).toBe("my-old-server-2");
    expect(files.links).toEqual({});
  });

  it("stays when it is this computer's own", () => {
    const files = folder({ SingletonLock: "9f8e7d6c5b4a-14", SingletonCookie: "1234567890" });
    expect(clearLeftoverLock("profile", { ...files, computer: "9f8e7d6c5b4a" })).toBeNull();
    expect(Object.keys(files.links)).toEqual(["SingletonLock", "SingletonCookie"]);
  });

  it("does nothing in a folder that has none, or that isn't there yet", () => {
    expect(clearLeftoverLock("profile", { ...folder({ Default: "" }), computer: "9f8e7d6c5b4a" })).toBeNull();
    expect(clearLeftoverLock(join("no", "such", "folder"))).toBeNull();
  });
});

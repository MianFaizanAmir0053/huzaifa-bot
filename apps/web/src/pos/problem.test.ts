import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { notePosProblem, readPosProblem } from "./problem";

// The private bucket, as far as this needs it.
function storage(broken = false) {
  const files = new Map<string, Blob>();
  const upload = vi.fn(async (name: string, file: Blob) => {
    if (broken) return { error: new Error("storage is down") };
    files.set(name, file);
    return { error: null };
  });
  const download = async (name: string) => ({ data: files.get(name) ?? null, error: null });
  const client = { storage: { getBucket: async () => ({ data: {} }), from: () => ({ upload, download }) } } as unknown as SupabaseClient;
  return { client, files, upload };
}

describe("the till's last problem", () => {
  afterEach(() => vi.restoreAllMocks());

  it("is kept, and the next one replaces it", async () => {
    const { client } = storage();
    expect(await readPosProblem(client)).toBeNull();
    await notePosProblem(client, "save", new Date("2027-02-10T12:00:00Z"));
    await notePosProblem(client, "format", new Date("2027-02-10T12:01:00Z"));
    expect(await readPosProblem(client)).toEqual({ kind: "format", at: "2027-02-10T12:01:00.000Z" });
  });

  it("writes a wrong key once a minute at most", async () => {
    const { client, upload } = storage();
    for (const second of ["00", "20", "59"]) await notePosProblem(client, "key", new Date(`2027-02-10T12:00:${second}Z`));
    expect(upload).toHaveBeenCalledTimes(1);
    await notePosProblem(client, "key", new Date("2027-02-10T12:01:00Z"));
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("never throws: neither when it can't be kept, nor when the file is unreadable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(notePosProblem(storage(true).client, "save")).resolves.toBeUndefined();
    const { client, files } = storage();
    files.set("pos-problem.json", new Blob(["{"]));
    expect(await readPosProblem(client)).toBeNull();
    files.set("pos-problem.json", new Blob(['{"kind":"other","at":"2027-02-10T12:00:00Z"}']));
    expect(await readPosProblem(client)).toBeNull();
  });
});

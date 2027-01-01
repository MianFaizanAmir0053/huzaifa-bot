import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CONFIG_BUCKET, ensureConfigBucket } from "../shop/settings-store";

// Why the last report from the shop PC didn't do all it should, for the admin. The next good report settles it: a problem
// counts only while it is newer than that (status.ts), so nobody has to clear it.
// key: signed with another key than the website's. format: not a report this version can read. save: the database didn't
// take it. arrivals: stock and prices are saved, the new products aren't.
const ProblemSchema = z.object({ kind: z.enum(["key", "format", "save", "arrivals"]), at: z.iso.datetime() });
export type PosProblem = z.infer<typeof ProblemSchema>;

// A small private file next to the shop's settings, so no migration is needed, and it can be written when the database can't.
const OBJECT = "pos-problem.json";
// Anyone can send a report with a wrong key, so those don't get to write each time.
const KEY_EVERY_MS = 60_000;
let keyNotedAt = 0;

// Never throws: the shop PC gets its answer either way.
export async function notePosProblem(client: SupabaseClient, kind: PosProblem["kind"], now = new Date()): Promise<void> {
  if (kind === "key") {
    if (now.getTime() - keyNotedAt < KEY_EVERY_MS) return;
    keyNotedAt = now.getTime();
  }
  try {
    await ensureConfigBucket(client);
    const { error } = await client.storage
      .from(CONFIG_BUCKET)
      .upload(OBJECT, new Blob([JSON.stringify({ kind, at: now.toISOString() })], { type: "application/json" }), { upsert: true, contentType: "application/json", cacheControl: "0" });
    if (error) throw error;
  } catch (error) {
    console.error("The till's problem could not be noted", { kind, error });
  }
}

// Null: none was ever noted, or the file can't be read. Silence still shows without it.
export async function readPosProblem(client: SupabaseClient): Promise<PosProblem | null> {
  try {
    const { data } = await client.storage.from(CONFIG_BUCKET).download(OBJECT);
    return data ? (ProblemSchema.safeParse(JSON.parse(await data.text())).data ?? null) : null;
  } catch {
    return null;
  }
}

import "server-only";
import type { PostgrestError } from "@supabase/supabase-js";
import { isMissingSchema } from "@/catalog/repository";
import { LANDING_BASE_COLUMNS, LANDING_COLUMNS } from "./pages";

// Reads landing page rows with every column. Until the drops migration is applied there is no is_drop column: the
// same read without it keeps landing pages working (none of them is a drop then, and `withDrops` is false). An
// error that remains is the caller's to handle, a missing table included.
export async function readLandingRows<T>(
  read: (columns: string) => PromiseLike<{ data: T | null; error: PostgrestError | null }>,
): Promise<{ data: T | null; error: PostgrestError | null; withDrops: boolean }> {
  const first = await read(LANDING_COLUMNS);
  if (!first.error || !isMissingSchema(first.error)) return { data: first.data, error: first.error, withDrops: true };
  const second = await read(LANDING_BASE_COLUMNS);
  return { data: second.data, error: second.error, withDrops: false };
}

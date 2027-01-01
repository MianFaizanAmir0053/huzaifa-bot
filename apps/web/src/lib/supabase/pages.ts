import type { PostgrestError } from "@supabase/supabase-js";

// The database answers at most 1,000 rows per request, and leaves out the rest without a word.
const PAGE = 1_000;

// All rows of a query, a page at a time. `read` has to sort by something that is unique, or a row can slip through between
// two pages.
export async function readPages<Row>(
  read: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: PostgrestError | null }>,
): Promise<{ data: Row[]; error: null } | { data: null; error: PostgrestError }> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await read(from, from + PAGE - 1);
    if (error) return { data: null, error };
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return { data: rows, error: null };
  }
}

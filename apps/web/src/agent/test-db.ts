import type { SupabaseClient } from "@supabase/supabase-js";

// The few queries of the waiting messages (waiting-store.ts), answered from memory: for tests.

export type TestRow = Record<string, unknown>;

// "candidate_scores->waiting->>takenAt", as PostgREST reads it.
const at = (row: TestRow, path: string): unknown =>
  path.split(/->>?/).reduce<unknown>((value, key) => (value && typeof value === "object" ? (value as TestRow)[key] : undefined), row);

class Query implements PromiseLike<{ data: unknown; count: number; error: null }> {
  private readonly tests: ((row: TestRow) => boolean)[] = [];
  private sort?: string;
  private one = false;
  constructor(
    private readonly rows: TestRow[],
    private readonly change?: TestRow,
  ) {}
  private where(test: (row: TestRow) => boolean): this {
    this.tests.push(test);
    return this;
  }
  eq = (path: string, value: unknown) => this.where((row) => at(row, path) === value);
  in = (path: string, values: readonly unknown[]) => this.where((row) => values.includes(at(row, path)));
  gte = (path: string, value: string) => this.where((row) => String(at(row, path)) >= value);
  select = () => this;
  returns = () => this;
  limit = () => this;
  order = (path: string) => {
    this.sort = path;
    return this;
  };
  maybeSingle = () => {
    this.one = true;
    return this;
  };
  then<A, B>(done: (result: { data: unknown; count: number; error: null }) => A | PromiseLike<A>, failed?: (error: unknown) => B | PromiseLike<B>): Promise<A | B> {
    const found = this.rows.filter((row) => this.tests.every((test) => test(row)));
    if (this.change) for (const row of found) Object.assign(row, structuredClone(this.change));
    if (this.sort) found.sort((a, b) => String(at(a, this.sort!)).localeCompare(String(at(b, this.sort!))));
    // Copies, as from a real database: a row read before a change doesn't change with it.
    const data = structuredClone(found);
    return Promise.resolve({ data: this.one ? (data[0] ?? null) : data, count: found.length, error: null as null }).then(done, failed);
  }
}

export class TestDb {
  readonly tables: Record<string, TestRow[]> = { agent_runs: [], messages: [], conversations: [], contacts: [] };
  private sequence = 0;
  constructor(private readonly now: () => number) {}

  insert(table: string, row: TestRow): TestRow {
    const saved = { id: `${table}-${++this.sequence}`, created_at: new Date(this.now() + this.sequence).toISOString(), ...structuredClone(row) };
    this.tables[table]!.push(saved);
    return saved;
  }

  readonly client = {
    from: (table: string) => ({
      select: () => new Query(this.tables[table]!),
      update: (change: TestRow) => new Query(this.tables[table]!, change),
      insert: async (row: TestRow) => {
        this.insert(table, row);
        return { error: null };
      },
    }),
  } as unknown as SupabaseClient;
}

// Shipshape sample-mode template: a stand-in for the Supabase client, with the common query calls.
// Copy to lib/sample/client.ts. Rows live in memory (./data.ts), so edits work until the dev server restarts.
// Supports: select (count/head), insert, upsert, update, delete, eq, gt, gte, lte, in, is, not(col,'is',null),
// ilike, or('a.eq.x,b.gte.y,c.is.null'), order (ascending, nullsFirst), limit, range, single, maybeSingle,
// .select() after a write, rpc (returns []), auth.getUser / getSession / signOut. .single() errors unless exactly
// one row matches, like Supabase. Not supported: embedded selects of related rows (`author:user_id (*)`) and storage;
// for those, add the joined fields to the rows in data.ts, or a small stub.
// If the app calls something else, the query throws with the name, so you see it in the server log.
import { SAMPLE_USER, sampleTables, type Row, type Tables } from './data';

/** Sample mode: dev server with no Supabase URL. Never in production.
 *  Next.js as written. SvelteKit: `import { dev } from '$app/environment'` and
 *  `import { PUBLIC_SUPABASE_URL } from '$env/static/public'`, then `dev && !PUBLIC_SUPABASE_URL`.
 *  Vite: `import.meta.env.DEV && !import.meta.env.VITE_SUPABASE_URL`. */
export const isSampleMode = () => !process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NODE_ENV === 'development';

/** Upsert conflict column per table (default `id`). */
const UPSERT_KEY: Record<string, string> = {};

type Filter = (r: Row) => boolean;
type Result = { data: unknown; error: { code: string; message: string } | null; count?: number | null };
// What Supabase returns from .single() when the number of rows isn't exactly one. Apps check it to mean "not found".
const notOne = (n: number) => ({ code: 'PGRST116', message: `JSON object requested, multiple (or no) rows returned (${n} rows)` });

const cmp = (a: unknown, b: unknown) => {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b));
};
const like = (pattern: string) => new RegExp(`^${pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.')}$`, 'i');

function orPart(col: string, o: string, raw: string): Filter {
  const val = raw === 'true' ? true : raw === 'false' ? false : raw === 'null' ? null : raw;
  switch (o) {
    case 'eq': return (r) => r[col] === val || String(r[col]) === raw;
    case 'neq': return (r) => r[col] !== val && String(r[col]) !== raw;
    case 'is': return (r) => (val === null ? r[col] == null : r[col] === val);
    case 'gt': return (r) => r[col] != null && cmp(r[col], val) > 0;
    case 'gte': return (r) => r[col] != null && cmp(r[col], val) >= 0;
    case 'lt': return (r) => r[col] != null && cmp(r[col], val) < 0;
    case 'lte': return (r) => r[col] != null && cmp(r[col], val) <= 0;
    default: throw new Error(`Sample client: unsupported filter ${col}.${o}`);
  }
}

class Query implements PromiseLike<Result> {
  private filters: Filter[] = [];
  private sorts: { col: string; asc: boolean; nullsFirst: boolean }[] = [];
  private from = 0;
  private max = Infinity;
  private one = false;
  private strict = false; // .single(): error unless exactly one row
  private head = false;
  private returning = false;
  private kind: 'select' | 'update' | 'delete' | 'insert' | 'upsert' = 'select';
  private values: Row | Row[] = {};

  private table: string;
  constructor(table: string) {
    this.table = table;
  }

  select(_cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.kind === 'select') this.head = !!opts?.head;
    else this.returning = true;
    return this;
  }
  update(values: Row) { this.kind = 'update'; this.values = values; return this; }
  delete() { this.kind = 'delete'; return this; }
  insert(values: Row | Row[]) { this.kind = 'insert'; this.values = values; return this; }
  upsert(values: Row | Row[]) { this.kind = 'upsert'; this.values = values; return this; }

  eq(col: string, val: unknown) { this.filters.push((r) => r[col] === val); return this; }
  neq(col: string, val: unknown) { this.filters.push((r) => r[col] !== val); return this; }
  gt(col: string, val: unknown) { this.filters.push((r) => r[col] != null && cmp(r[col], val) > 0); return this; }
  gte(col: string, val: unknown) { this.filters.push((r) => r[col] != null && cmp(r[col], val) >= 0); return this; }
  lt(col: string, val: unknown) { this.filters.push((r) => r[col] != null && cmp(r[col], val) < 0); return this; }
  lte(col: string, val: unknown) { this.filters.push((r) => r[col] != null && cmp(r[col], val) <= 0); return this; }
  in(col: string, vals: unknown[]) { this.filters.push((r) => vals.includes(r[col])); return this; }
  is(col: string, val: null | boolean) { this.filters.push((r) => (val === null ? r[col] == null : r[col] === val)); return this; }
  not(col: string, o: string, val: unknown) {
    if (o !== 'is' || val !== null) throw new Error(`Sample client: unsupported not(${col}, ${o})`);
    this.filters.push((r) => r[col] != null);
    return this;
  }
  ilike(col: string, pattern: string) { const re = like(pattern); this.filters.push((r) => re.test(String(r[col] ?? ''))); return this; }
  or(expr: string) {
    const parts = expr.split(',').map((p) => {
      const [col, o, ...rest] = p.split('.');
      return orPart(col, o, rest.join('.'));
    });
    this.filters.push((r) => parts.some((f) => f(r)));
    return this;
  }
  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean }) {
    const asc = opts?.ascending ?? true;
    this.sorts.push({ col, asc, nullsFirst: opts?.nullsFirst ?? !asc });
    return this;
  }
  limit(n: number) { this.max = n; return this; }
  range(a: number, b: number) { this.from = a; this.max = b - a + 1; return this; }
  maybeSingle() { this.one = true; return this; }
  single() { this.one = this.strict = true; return this; }

  private run(): Result {
    const tables = sampleTables();
    const rows = (tables[this.table] ??= []);
    const match = (r: Row) => this.filters.every((f) => f(r));
    let touched: Row[] = [];
    if (this.kind === 'insert' || this.kind === 'upsert') {
      const key = UPSERT_KEY[this.table] ?? 'id';
      for (const v of [this.values].flat()) {
        const row: Row = { id: v.id ?? `${this.table}-${rows.length + 1}-${Date.now()}`, created_at: new Date().toISOString(), ...v };
        const i = this.kind === 'upsert' ? rows.findIndex((r) => r[key] === row[key]) : -1;
        if (i >= 0) rows[i] = { ...rows[i], ...row };
        else rows.push(row);
        touched.push(row);
      }
    } else if (this.kind === 'update') {
      touched = rows.filter(match);
      for (const r of touched) Object.assign(r, this.values);
    } else if (this.kind === 'delete') {
      touched = rows.filter(match);
      tables[this.table] = rows.filter((r) => !match(r));
    }
    if (this.kind !== 'select') {
      const data = this.returning ? touched.map((r) => ({ ...r })) : null;
      if (this.strict && data && data.length !== 1) return { data: null, error: notOne(data.length) };
      return { data: this.one && Array.isArray(data) ? (data[0] ?? null) : data, error: null };
    }

    let out = rows.filter(match);
    for (const s of [...this.sorts].reverse())
      out = [...out].sort((a, b) => {
        const x = a[s.col], y = b[s.col];
        if (x == null || y == null) return x == null && y == null ? 0 : (x == null) === s.nullsFirst ? -1 : 1;
        return s.asc ? cmp(x, y) : cmp(y, x);
      });
    const count = out.length;
    out = out.slice(this.from, this.from + this.max).map((r) => ({ ...r }));
    if (this.head) return { data: null, error: null, count };
    if (this.strict && out.length !== 1) return { data: null, error: notOne(out.length), count };
    return { data: this.one ? (out[0] ?? null) : out, error: null, count };
  }

  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return Promise.resolve().then(() => this.run()).then(ok, fail);
  }
}

export const sampleClient = () => ({
  from: (table: keyof Tables & string) => new Query(table),
  rpc: async () => ({ data: [], error: null }),
  auth: {
    getUser: async () => ({ data: { user: { id: SAMPLE_USER } }, error: null }),
    getSession: async () => ({ data: { session: { user: { id: SAMPLE_USER }, access_token: 'sample', expires_at: 4102444800 } }, error: null }),
    signOut: async () => ({ error: null }),
  },
});

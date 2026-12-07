// Shipshape sample-mode template: made-up rows for every table the app reads.
// Copy to lib/sample/data.ts and fill in build(). Nothing here may be real: no real names besides the
// owner's, no real emails, card numbers, addresses, health or money data.
// Build dates from today so the app always looks current, and seed the random numbers so every run matches.

export type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;

export const SAMPLE_USER = 'sample-user';

export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Today as YYYY-MM-DD. Use the app's own helper instead if it has a time zone rule. */
export const today = () => new Date().toLocaleDateString('en-CA');
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const round = (n: number) => Math.round(n * 100) / 100;

function build(): Tables {
  const day = today();
  const rand = rng(7);
  void rand;
  return {
    // table_name: [{ id: '…', user_id: SAMPLE_USER, created_at: `${day}T12:00:00Z`, … }],
  };
}

// On globalThis so pages and server actions share one copy, even across hot reloads.
const store = globalThis as unknown as { __shipshapeSample?: Tables };
export const sampleTables = () => (store.__shipshapeSample ??= build());

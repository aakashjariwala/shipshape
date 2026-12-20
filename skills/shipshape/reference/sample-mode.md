# Adding a sample mode

Read this when an app shows personal data and has no demo mode. It changes app code, so the user has said yes first (rule 1 in `SKILL.md`).

Most apps worth showing read from a database, and the screenshots must not show real rows. The fix that worked on Next.js + Supabase apps: when `next dev` runs with no Supabase URL, swap the database client for an in-memory one full of made-up rows, and skip the login.

1. Copy `$SKILL/templates/sample-mode/client.ts` and `data.ts` into `lib/sample/`. The client covers the usual Supabase query calls (select with count, insert, upsert, update, delete, eq, gt/gte/lt/lte, in, is, not-is-null, ilike, `or()`, order, limit, range, single, `.select()` after a write, rpc, auth), jsonb paths (`edit_plan->duration` in a select, filter or order) and embedded selects of related rows (`asset:assets(title)`). Anything else throws with its name.
2. Find every query: `grep -rn "\.from('" app lib components`. For each table, note the columns the app reads and the filters it uses. Then fill `build()` in `data.ts` with rows for every table:
   - Made up, but believable for the person who'll see the screenshots: realistic names of places and merchants, round-ish amounts, a few months of history so charts have a shape.
   - Dates relative to today, a seeded random generator (so every run matches), and nothing real: emails on `example.com`, phone numbers with `555`, no real card numbers or addresses.
   - Match what the code expects: numbers as numbers, `null` where columns are empty, ids that constants in the code look up (e.g. a hard-coded account id).
3. Wire it in, all behind `isSampleMode()` (no Supabase URL **and** a dev server, so a production deploy without keys can never serve it; the template's comment has the check for SvelteKit and Vite):
   - the server client helper (e.g. `lib/supabase/server.ts`): `if (isSampleMode()) return sampleClient() as unknown as SupabaseClient;`
   - the auth gate (`proxy.ts` / `middleware.ts`): return `NextResponse.next()` first thing in sample mode
   - any paid API call (Claude, OpenAI, Stripe): return canned results in sample mode
   - file storage (R2, S3, Supabase Storage) behind presigned or public URLs: return local paths in sample mode (`/sample/<key>`) and put made-up media in `public/sample/`. Make posters by drawing abstract HTML (gradients, shapes, a word or two) and screenshotting it with Playwright, and short clips from a poster with ffmpeg (`-loop 1 -i poster.png -t 3 -vf scale=720:-2 -pix_fmt yuv420p`). ffmpeg's `drawtext` isn't in every build, so draw text in the HTML
   - browser-side Supabase clients, if the app writes from the browser: same swap, or leave writes failing quietly. In SvelteKit that includes universal `+layout.ts` / `+page.ts` loads, which also run in the browser
4. Run it, open every page, and watch the server log for `Sample client: unsupported …`. Add what's missing. The in-memory client doesn't fill in column defaults, so adding a row can crash a page that expects them: give it a list of defaults per table and apply them on insert.
5. Typecheck, lint and run the tests with the repo's own scripts (`npm run typecheck`, not a bare `tsc`: Next.js 16 needs `next typegen` first). Commit it on its own (`Sample mode: …`), separate from the README commit, and say in the README that screenshots use sample data and where it lives.

Not Supabase? Same idea: find the one place data comes from (an API client, an ORM, `fetch` wrappers) and give it a sample branch. Seed scripts that write a local file or local database work too (`LOCAL_DATA_DIR=.shipshape/demo-data`).

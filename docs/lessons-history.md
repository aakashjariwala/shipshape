# Lessons that became fixes

Each of these came up in a run, sat in `skills/shipshape/LESSONS.md`, and was then fixed in a script or written into `SKILL.md` or a `reference/` file. They're kept here for history and aren't read during a run. Newer ones are in `CHANGELOG.md`.

- 2026-12-15 (a PyTorch + OpenCV pipeline with no UI):
  - The hero duplicated `<page>.png` a second time. `capture.mjs` now warns which file to delete.
  - Data stored on `boxes` in `cuts.mjs` under its own key crashed `film.mjs` ("source image cannot be decoded"). It now loads only cutouts.

- 2026-12-11 (a phone-first Next.js app with file storage, run next to a one-prompt baseline):
  - The phone-only hero needed a hand-made script a second time. `capture.mjs` now makes a row of phones for the hero and social card when the hero page has no desktop shot, or with `hero: { phones: [...] }`.
  - A phone demo at 520 px came out 7.4 MB. Phone-sized demos now default to a 400 px GIF, and the size warning names videos playing in the page.
  - The sample client couldn't read jsonb paths or embedded selects. The template now handles both; `SKILL.md` covers storage stubs and made-up media.
  - A tangled diagram had to be wrapped in HTML to look at. `diagram.mjs` now writes `.shipshape/<name>-preview.png`.

- 2026-12-13 (a Next.js app with sample mode, and a Pygame game):
  - A still drawn outside the browser (`"desktop": false, "mobile": false`) stopped becoming the hero when phone-only heroes came in. `capture.mjs` uses it again.
  - Adding a row in sample mode crashed the page: the in-memory client doesn't fill in column defaults. Give it a list of defaults per table and apply them on insert.
  - For a game, a script can play it: search over key presses with the game's own classes, then feed the winning keys to the real main loop and save frames. Slow the clock to match the video, so on-screen times are right.
  - Labeled close-ups work on a still too: serve a page with the picture as the focus's background, and put the marked parts inside the focus.
  - In a recording with a still background, `img2webp` is far smaller than whole-frame WebP (4 MB against 25). Give held frames their own duration: it drops repeats.
  - `check.mjs` counted an unused starter test and missed a Django app's `tests.py`, so a cleanup lowered the score. It counts `tests.py` now, unless it's the empty starter.
  - Sample data that counts from today puts classes on a Sunday if that's when you capture. Start the server from a script in `.shipshape/` that pins `today` to a weekday.
  - Each close-up gets its own browser session, so one behind a login needs the login steps and then a `goto`.

- 2026-12-09 (runs as a new user on a Python CLI, an npm library, a Django/Wagtail site, an Expo app and an MV2 Chrome extension):
  - A Django debug page was saved as the home screenshot twice, and its environment dump put a personal email in the image. `capture.mjs` now warns on HTTP 4xx/5xx, never saves a Django, Werkzeug, Rails or Laravel debug page, and names the page when `waitFor` times out.
  - A library lost about 13 points for having no screenshots or demo. `check.mjs` now scores a library's code examples instead.
  - A template's committed `.env` of placeholders (`my-secret-key`, a public demo API) capped the score at 40. Placeholders, flags and URLs without credentials no longer count as secrets.
  - `ci.mjs` couldn't install a Poetry project on Python 3.9, because a new venv's pip was too old. It now upgrades pip first and reads `poetry.lock`.
  - The pnpm shim for commit hooks came up a second time; it's in `SKILL.md` now. So are Expo web captures and CLI screenshots from `--export-svg`.

- 2026-12-08 (first runs as a new user, on an unseen SvelteKit app and a Next.js monorepo):
  - `check.mjs` didn't see SvelteKit's `$env/static` and `$env/dynamic` imports as env vars. It does now.
  - The privacy scan flagged Stripe's published test card number on a pricing page. Published test cards now pass.
  - An app split across two hosts needed two configs, and the second overwrote the hero. Pages now take their own `baseUrl` and `displayUrl`, and `hero: false` exists.
  - A demo recorded right after `--only` showed stale screens while Next.js compiled routes. The flow's pages now load once before recording.
  - The sample-mode template assumed Next.js, and its `.single()` never errored. It now notes the SvelteKit and Vite checks, errors like Supabase does, and has `auth.getSession`.
  - A run skipped a failing commit hook with `--no-verify` and told the user afterwards. `SKILL.md` now says to ask first.

- 2026-12-07 (trial runs on unseen Vite/Vue, Astro and Flask repos):
  - `astro dev` sent itself to the background and the run failed with "server exited early". `capture.mjs` now says what happened and how to stop it; `SKILL.md` step 3 covers foreground commands, `build && preview` for static sites, package managers and seeded logins for server-rendered apps.
  - `astro preview` listens on `::1` only, so the IPv4 port check missed it. `capture.mjs` now checks both.
  - Vue DevTools and Astro's toolbar showed in screenshots. Both are now hidden with the other dev overlays (plus Nuxt, Svelte inspector, TanStack Query).
  - A scroll on a page too short to scroll left a still stretch in the GIF. `capture.mjs` now warns about it.
  - A slow scroll over a text-heavy page pushed the GIF past 8 MB. The size warning now names that cause.
  - `check.mjs` flagged Vite and Astro built-ins (`BASE_URL`, `MODE`, `DEV`, `PROD`, `SSR`, `SITE`) as undocumented env vars. They're now treated as standard.

- 2026-12-07: in a copy of a team project, `check.mjs` scored the team's original repo, because gh's default remote was `upstream`. It now reads the repo `origin` points to. Pass `-R owner/repo` to every `gh` command in such repos.
- 2026-12-07: `check.mjs` missed a Mapbox token that GitHub then blocked. It now reports Mapbox tokens (public ones as low).

- 2026-12-13 (a Spring Boot class project):
  - `check.mjs` didn't see Spring's `${DB_PASSWORD}` in `application.properties`, so it said no env vars were used. It reads them now, and `System.getenv` in Java.
  - JUnit 4 classes are skipped silently when the project only runs JUnit 5. Compare the number of test classes with the number that ran.
  - On macOS, `./mvnw` without `JAVA_HOME` can hang at full CPU on the `/usr/bin/java` stub. Set `JAVA_HOME` first.
  - Open a few pages signed out as well: that's how missing access checks show up, and the README should say so.
  - Before testing an app that sends email, empty its mail login so nothing real goes out.

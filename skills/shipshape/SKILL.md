---
name: shipshape
description: Make a repo portfolio-ready. Runs the app with sample data, captures framed screenshots, a hero image, a social preview card and a short demo film made from real pieces of the app, writes a polished README, gives the repo an honest 0–100 score against pinned benchmark repos with the changes worth the most points, checks secrets in the full git history, scans every screenshot for personal data and delivers it all on a new branch. Use when the user asks to write or improve a README, make a repo look professional, add screenshots, a demo video or a demo GIF to a repo, refresh README screenshots after the app changed, add a sample-data mode so an app can be shown without real data, get a repo ready to go public, or runs /shipshape.
---

# Shipshape

Turn the current repo into something worth showing: real visuals, a README that sells it, and a clean bill of health. Work in the repo the user is in (or the path they name).

Scripts live in this skill's folder (the base directory shown when this skill loads). Below, `$SKILL` means that folder.

## Rules (never break these)

- **Never capture real personal data.** Run the app in its sample / demo / local mode. If it has none and shows personal data (health, money, messages, emails, addresses), offer to add one (see **Adding a sample mode**) and wait for a yes, since that changes app code. Don't guess, and never point capture at the real database.
- **Every privacy finding gets resolved.** `capture.mjs` scans the text on every screenshot and demo step for emails, phone numbers, card numbers and endings, addresses, ID numbers, tokens and health terms, and reads each image with OCR for text the page itself doesn't hold (chart numbers, photos, stills drawn outside a browser). Fix each one (sample data, `hide`, or drop the page). Add something to `privacy.allow` only when the user says it's meant to be public, like a contact email.
- **Never screenshot a server you didn't start.** `capture.mjs` refuses a port that's already in use. Don't work around that.
- **Never push to the default branch, change repo visibility or edit GitHub settings** (description, topics, homepage, social image). Do the work on a new branch, then *suggest* those settings with the exact `gh` commands and let the user say yes.
- **Never print a full secret.** The check script shows previews only. Keep it that way.
- Ask before pushing the branch or opening a PR.
- **Don't skip the repo's checks.** If a commit hook or CI step fails for a reason that isn't your change, ask before using `--no-verify`, and say what fails and how to fix it.

## Steps

### 0. Preflight
Run `node "$SKILL/scripts/doctor.mjs" . --fix`. It installs Playwright and Chromium into the skill folder if they're missing (the first run takes a minute) and checks the rest. On `FAIL`, stop and tell the user the `fix:` line. On `warn`, carry on and mention it once: no `ffmpeg` means no GIF or MP4, no OCR package means text inside images goes unchecked (`--fix` installs it; if that failed, say so in the report), no signed-in `gh` means the GitHub part of the score is skipped, and uncommitted changes should be committed or stashed first (ask before touching them).

### 1. Check the repo
Run `node "$SKILL/scripts/check.mjs" .` and keep the JSON. `safety` is a pass/fail gate (secrets in the code or history, secret files, `.gitignore`, committed dependencies). If it fails, put that first in your report; a real leak caps the score at 40 (`scoreWithoutCap` has the score underneath: report both, or a much better repo reads as 40 → 40). `otherBranch: true` means the secret isn't in this branch's history.

The score has five areas of 20 points: first impression, shows the work, easy to run, engineering and depth. The script measures about 60 points. The rest are judgment calls listed in `reviewTodo`, each with a guide. Grade them after step 2, once you've read the project:
- Write `.shipshape/review-before.json`: `{ "<id>": { "points": n, "why": "the evidence, quoting the README or naming the file", "fix": "what would earn the rest" } }`, then run `check.mjs . --review .shipshape/review-before.json`. That's the **before** score.
- Grade what's there, not what it could become. Use the guide's anchors, and don't round up: the benchmark repos were graded the same way, and well-known projects land in the 60s and 70s.
- `run.works` before you've run the app: grade what the README covers and say it's untested. After step 4 you know.
- If `github` starts with `skipped`, the GitHub items don't count: say so when you report the score.

### 2. Understand the project
Read the existing README, `package.json` (or the equivalent), the main entry points and routes, `.env.example`, `AGENTS.md` / `CLAUDE.md`, and `git log --oneline | head -40`. Work out:
- the one-line pitch (what it is and who it's for, in plain words, no hype)
- the 3–6 features worth showing, and which page shows each one
- the stack and how the parts connect (for the architecture diagram)
- how to run it locally, and **how to run it with sample data** (look for no-keys fallbacks, seed scripts, `data/*.json`, a demo mode, MSW mocks). If there's none, see **Adding a sample mode**
- the live URL if there is one (`gh repo view --json homepageUrl`, Vercel/Netlify config, README links)

Don't ask anything yet. Questions you can't answer from the repo (at most 2, usually: who's the audience, employers or developers, and is there a live URL) go in the plan check at the end of step 3.

### 3. Plan the capture
Read `$SKILL/LESSONS.md` first: it holds what earlier runs got wrong.

Write `.shipshape/capture.json` (and make sure `.shipshape/` is in `.gitignore`):

```json
{
  "name": "Project Name",
  "start": { "command": "npm run dev -- -p 3077", "port": 3077, "env": { "SUPABASE_URL": "" } },
  "baseUrl": "http://localhost:3077",
  "displayUrl": "project.vercel.app",
  "colorScheme": "dark",
  "outDir": "docs/readme",
  "hero": "home",
  "hide": [".sample-data-banner"],
  "pages": [
    { "name": "home", "path": "/", "waitFor": "main" },
    { "name": "stats", "path": "/stats", "mobile": false, "fullPage": false }
  ],
  "features": [
    { "name": "streaks", "page": "stats", "focus": "#streaks",
      "labels": [{ "at": "#streaks .today", "text": "Today counts at midnight" }] }
  ],
  "flow": [
    { "goto": "/" }, { "wait": 1200 },
    { "scroll": 900, "duration": 1600 }, { "wait": 800 },
    { "click": "text=History", "after": 1200 }
  ],
  "social": { "title": "Project Name", "tagline": "One-line pitch.", "tags": ["Next.js", "Supabase"] },
  "theme": { "accent": "#3dcb8c" }
}
```

- Use `http://localhost:<port>` for `baseUrl`, not `127.0.0.1`: Next.js dev blocks its own scripts for other origins, so the page never hydrates (numbers stuck at 0, empty charts).
- `start.env` forces sample mode. Variables set here win over `.env.local` in Next.js and Vite, so set the keys the app checks to `""` to turn its database off. Use an unusual free port.
- Install with the repo's own package manager (its lockfile or the `packageManager` field). In a monorepo (pnpm/npm workspaces, Turborepo, Nx), install at the root and set `start.cwd` to the app's folder (e.g. `"apps/web"`); `outDir` and the README stay at the repo root. If pnpm or yarn isn't installed, `npx -y pnpm@<version> install --frozen-lockfile` works without a global install; when a commit hook calls it too, put a shim on `PATH` that runs `npx -y pnpm@<version> "$@"` instead of skipping the hook.
- `start.command` must stay in the foreground: Shipshape starts the server, waits for the port and stops it at the end. Call the dev binary directly (`./node_modules/.bin/vite --port 3171 --strictPort`) rather than a script that adds `--open` or chains other tasks. Astro 7+ sends `astro dev` to the background when it detects an AI agent: add `--ignore-lock`.
- Static sites and docs (Astro, Vite SPAs, Eleventy, Hugo): prefer `build && preview` over dev mode. Dev mode adds toolbars and can disable features that need a build (search indexes, image optimization). If you need dev mode (sample mode only runs there) and a feature reads build output, build first: `"npm run build && exec ./node_modules/.bin/vite dev --port 3177"`.
- Server-rendered apps with a login and an empty database (Flask, Django, Rails, Laravel): write a seed script in `.shipshape/` that creates made-up users and rows in a throwaway database under `.shipshape/`, point the app at it with `start.env`, and log in with an `if` step in each page's `before` (the browser keeps cookies across pages). On macOS, use a modern Python in a venv under `.shipshape/`: the system Python 3.9 lacks `hashlib.scrypt`, which recent Werkzeug uses for password hashes (or hash seeded passwords with `pbkdf2:sha256`).
- If there's no way to run it locally but there is a public live URL showing only demo or non-personal data, leave out `start` and set `baseUrl` to the live URL.
- `hide`: CSS selectors to hide in every capture, e.g. a "sample data" banner or cookie notice. Dev overlays (Next.js, Vite, Vue and Nuxt DevTools, Astro's toolbar, Svelte inspector, TanStack Query devtools) are always hidden. If you hide a sample-data banner, say in the README that screenshots use sample data.
- Pages: 2–5, each showing one feature. Per-page options: `waitFor` (selector; it may sit behind the `before` steps, like a page after a login), `before` (steps like the flow's, e.g. open a tab), `settleMs`, `fullPage`, `mobile: false`, `desktop: false`. Apps on several hosts (a dashboard on `dash.localhost`, public pages on `acme.localhost`) need one config: give those pages their own `baseUrl` and `displayUrl`, and use full URLs in the flow's `goto`. `"hero": false` skips the hero and social card. Phone-only apps (`desktop: false` on the hero page) get a row of up to three framed phones as the hero and social card on their own; `"hero": { "phones": ["upload", "drafts", "review"] }` picks which.
- `features`: close-ups of one part of the app each, with labels pointing at the real elements in it. This is what a README's **Features** section should show: a whole page shrinks its text until nobody can read it, and doesn't say where to look. Plan one for each of the 2–4 features that make this app different.
  - `focus`: the selector of the part to show, or a list (the crop covers all of them). Pick the smallest part that explains the feature: a card, a form, one row with its buttons. Any Playwright selector works, so an app without ids is fine: `section:has(h2:text-is('Orders'))`. `height` (px) shows only the top of something long and fades it out.
  - `page` reuses a page's path, steps and login; or give the feature its own `path`, `waitFor` and `before`. Use `before` to fill it with something worth seeing: an empty field explains nothing.
  - `labels` (up to 4, each 2–5 words): `at` is a selector inside the focus, `text` says what it does for the user, not its name ("One tap to queue it", not "Approve button"). Every label is a claim, so it has to be true in the code. Point at something near the edge of the crop, so the line doesn't run over other content, and keep two labels near the same side: one on each side squeezes the app between them. One good label beats two, so drop any that would fit every app ("One tap to add it"). The side is picked for you; `side` (left, right, top, bottom) overrides it.
  - `viewport`: a narrower window makes the same part bigger in the image. Start at `{ "width": 460, "height": 1000 }` for a card, a list or a row (its text stays readable on a phone), and go wider only for a grid or a table that needs it. `phone: true` uses a phone's size, which phone-only pages get on their own.
- Flow steps (also usable in a page's `before`): `goto`, `wait`, `click`, `hover`, `type: [selector, text]`, `fill: [selector, value]` (sets it at once; use for date and time inputs), `select: [selector, option value]`, `upload: [selector, file path from the repo root]`, `press`, `scroll` (+`duration`), `scrollTo` (+`offset`: px of space left above the element, default 80), and `{ "if": selector, "then": [steps] }` to run steps only when something is showing (e.g. log in to a local admin with a test password from the env you set, only when the login form is there); any step can add `after` (ms). Click by `href`, id or `data-*` attribute where you can; `text=` selectors break when the copy changes. A recording aims for 8–15 seconds showing the main thing the app does. No login screens, no long waits.
- `privacy.allow`: text the scan may ignore, as plain strings or `"/regex/"`, e.g. `{ "privacy": { "allow": ["me@mysite.dev"] } }`. Only with the user's yes.
- Theme: the hero and social card sit on a deep shade of the app's own color, picked from the hero screenshot. If it picks the wrong color (a photo, a status badge), set `theme.accent` to the brand color. `theme.background` takes any CSS background instead. Inline screenshots have no backdrop: just the window with a thin border, so a README of several shots doesn't repeat the same gradient. `"theme": { "inlineBackdrop": true }` puts them on the backdrop too. The browser frame matches each screenshot: light around a light page, dark around a dark one.

**Check the plan with the user before running anything.** One short message, 10 lines at most. The demo's shots come from the code at this point, so they can still change once you see the screens:
- how it will run: the start command, and where the sample data comes from (existing demo mode, a seed script in `.shipshape/`, or a sample mode you'd add to the app's code)
- the pages to capture and the feature close-ups with their labels, one line each, and the demo: a film (its 3 or 4 headlines in order, see `$SKILL/FILM.md`) or the plain recording, and why
- what changes in the repo: a new branch with the README and `docs/readme/` images, the `.gitignore` and `.env.example` fixes, and any app code (sample mode) as its own commit
- if the repo has no CI and is on GitHub: offer to add a workflow that runs its own checks on every push (see step 6)
- a secret or personal data you already found, in one line: where it is, and that it stays out of every image
- your questions from step 2, if any

Wait for a yes, and take any changes into the config. Skip this only for a refresh, or when the user already said to go ahead without asking.

### 4. Capture
Run `node "$SKILL/scripts/capture.mjs" .shipshape/capture.json`. Then **look at every image it lists** (Read the PNGs). Check for: error pages, loading spinners, empty states, cookie banners, dev overlays (the Next.js "N" badge or error toast), and any personal data. Read the `privacy` list in the output too: it catches text you might miss, on the page and inside the images (`imagesRead` says how many OCR read; a finding marked `(text in the image)` came from it). OCR misreads small or stylized text and sees no faces, maps or handwriting, so it doesn't replace looking. Fix the config (selectors, waits, `before` steps, env) and run again until every image is good and `privacy` is empty. Delete images you won't use.

**The demo.** By default it's a film: read `$SKILL/FILM.md` and follow it, with `"flow"` left out of the config. Take the screenshots first, since the film uses the same sample data. If the app suits a plain recording better (FILM.md says when), write a `flow` and `capture.mjs` records it as `demo.gif`.

For each `feature-*.png`, also check that every line ends on the right thing and crosses nothing that matters, and that the text can be read at phone width (about 360 px). A close-up that couldn't be taken is in `warnings`, and the others are still made.

While fixing one page or feature, `--only=<name>[,<name>]` retakes just those and `--no-demo` skips a recording. `--demo-only` remakes just the recording. `--frame-only` re-frames the last raw screenshots without starting the app, for a theme change.

Optional knobs for the recording: `gifWidth` (default 960, or 400 when `demoViewport` is phone-sized), `gifFps` (default 20), `desktopViewport`, `demoViewport`. The demo is recorded at 2x with each frame's real timing, and the GIF drops to 15 or 12 fps on its own if it would pass 8 MB. Leave `gifWidth` alone: a GIF narrower than the README column gets scaled up and looks blurry. If it's still too big, check for ambient animation (drifting background glows, shimmer): `"reducedMotion": true` records with prefers-reduced-motion on. Otherwise shorten the flow, cut long scrolls, or pause videos playing in the page.

Outputs: `docs/readme/<page>.png` (browser frame), `<page>-mobile.png` (phone frame), `feature-<name>.png` (labeled close-up), `hero.png`, `social-preview.jpg` (1280×640, for GitHub's social preview), `demo.avif` + `demo.webp` (film) or `demo.gif` (recording). Also `.shipshape/demo.mp4` (for LinkedIn/X posts, not committed).

### 5. Write the README
Follow `$SKILL/templates/README.template.md`. Rules:
- Lead with what it does for someone. The stack comes later.
- Plain, specific sentences. No "blazing fast", "seamless", "revolutionary", "powerful", no emoji walls, no badge spam (3–5 useful badges at most).
- Every feature claim has to be true in the code. Don't invent features, numbers or users.
- Keep anything that's true and useful from the old README (setup steps, env notes, gotchas), after checking it against the code: old notes often describe features that were removed. Put it under **Run it locally** / **How it works**.
- Architecture: one small Mermaid diagram (`flowchart LR`) of the real parts. Skip it for tiny projects. Write it to `docs/readme/architecture.mmd` and draw it with `node "$SKILL/scripts/diagram.mjs" docs/readme/architecture.mmd`: it makes a light and a dark SVG in the app's color (from `.shipshape/look.json`, written by the capture) and prints the `<picture>` markup to paste, with your alt text. Don't paste a ```` ```mermaid ```` block: GitHub shows pan and zoom controls on every one, and styles it its own way. Look at `.shipshape/<name>-preview.png` (both themes side by side, as GitHub shows them); if arrows tangle, cut crossing edges or group parts in a `subgraph`, and draw it again. If `diagram.mjs` fails (no Mermaid installed), fall back to the block and say so.
- Env vars: a table built from `.env.example`. Names and what they're for, never values.
- Under **Features**, use the `feature-*.png` close-ups, not whole pages. Don't repeat a label's words in the sentence next to it.
- Images: relative paths (`docs/readme/hero.png`), alt text that says what's shown, `width` on the phone shots so they sit side by side.

### 6. Fix the cheap stuff
On the same branch, fix what's safe and obviously right: add `.shipshape/` and missing `.env*` lines to `.gitignore`, create `.env.example` from the env vars the code reads (names and comments only). **Ask** before adding a LICENSE (suggest MIT for portfolio projects) and before touching anything else.

**CI**, if the user said yes in the plan check: run `node "$SKILL/scripts/ci.mjs" . --run`. It finds the install, lint, type check, test and build commands (Node, Python, Java; the root or app folders like `frontend/`), runs each in a fresh clone with no `.env` files, then `--write` writes `.github/workflows/ci.yml` with only the steps that passed and prints a badge. Put the badge first in the README's badge row and commit the workflow on its own (`CI: …`).
- Never put secrets in the workflow. If the build only fails because it needs env vars, add obviously fake public values under `env:` (e.g. `NEXT_PUBLIC_SUPABASE_URL: http://localhost`) or leave the build out, and say which.
- A failing step is a finding, not something to fix quietly: tell the user what failed and why (e.g. "the build treats 2 unused imports as errors in CI"), and offer the fix as its own commit. `?` means it failed on an older Python or Java than CI uses: it's kept in, so check the first CI run.
- If nothing but install would pass, don't add CI; say why. Other stacks: write the workflow by hand with the same rules.

### 7. Deliver
1. `git switch -c shipshape/readme` (or another free name). Commit the README, `docs/readme/` images and the hygiene fixes. Follow the repo's commit conventions.
2. Grade the review items again for the README you wrote, in `.shipshape/review-after.json`, with the same guides and the same strictness as before (your own work gets no benefit of the doubt), then run `check.mjs . --review .shipshape/review-after.json` for the **after** score.
3. Report to the user, short:
   - score before → after, one line per area, and the comparison from `benchmarks` (strong personal projects and the best in class)
   - the top items in `advice`: what to do and the points it's worth. A README run usually lands a repo in the 70s; past that it takes things only the owner can add (tests, a live deploy, the decisions behind the build). Say that plainly instead of promising 100
   - secrets or personal data found (file, commit, what to do: rotate the key first, then clean history with `git filter-repo` only if the repo is going public)
   - the GitHub settings to apply, as ready-to-run commands, e.g.
     `gh repo edit --description "…" --homepage "https://…" --add-topic nextjs --add-topic supabase`
     and that the social preview image has to be uploaded by hand (Settings → General → Social preview → `docs/readme/social-preview.jpg`). GitHub only shows that setting on public repos; for a private repo, say it's for when they go public (the check lists it under `later`)
   - where the demo MP4 is, for posting, and anything in the film that's a stand-in (drawn footage, a canned answer from a paid service)
   - if the user has a portfolio site: that a case study for it is one step away (see **Case study**)
4. Ask whether to push the branch and open a draft PR. On a yes: `git push -u origin HEAD` then `gh pr create --draft --fill`, using a PR body that shows the hero image and the before/after score.

### 8. Improve Shipshape
Every run should leave the skill a little better. After delivering, spend a minute on this:

1. List the friction from this run: anything that failed and needed a retry, anything you did by hand that a script could do, any image you had to retake, anything the user corrected.
2. For each item, pick one:
   - **Fix it** if the fix is small, generic and clearly right: a script bug, a missing option, a wrong or missing line in this file. Add a test when it touches `check.mjs` or `privacy.mjs`, then run `npm test --prefix "$SKILL"`.
   - **Note it** in `$SKILL/LESSONS.md` (one generic line) if it might be a one-off.
   - **Promote it** if `LESSONS.md` already has it: fix it in a script or this file, then move the line to the Promoted list.
   - **Skip it** if it was about that repo only.
3. Keep this file tight. When you add a line, look for one to cut or merge.
4. If `$SKILL` isn't inside a git repo (installed as a plugin), don't edit it: end your report with the fixes as suggestions the user can send as an issue: https://github.com/aakashjariwala/shipshape/issues/new?template=stuck.yml Otherwise, commit in the Shipshape repo (`git -C "$SKILL" rev-parse --show-toplevel`) on a branch, never its default branch: `git switch -c improve/<date>` unless you're already on a non-default branch. Never put repo names, personal data or secrets in the skill. Tell the user in one or two lines what changed in the skill, and ask before pushing.

If nothing went wrong, say so and skip the commit.

## Adding a sample mode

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
4. Run it, open every page, and watch the server log for `Sample client: unsupported …`. Add what's missing.
5. Typecheck, lint and run the tests with the repo's own scripts (`npm run typecheck`, not a bare `tsc`: Next.js 16 needs `next typegen` first). Commit it on its own (`Sample mode: …`), separate from the README commit, and say in the README that screenshots use sample data and where it lives.

Not Supabase? Same idea: find the one place data comes from (an API client, an ORM, `fetch` wrappers) and give it a sample branch. Seed scripts that write a local file or local database work too (`LOCAL_DATA_DIR=.shipshape/demo-data`).

## Case study

When the user wants this project on their portfolio site, write `.shipshape/showcase.json`, following `$SKILL/templates/showcase.example.json`: the card summary, the page intro, facts (status, when, team, the user's own part), stack, why it was built, features, how it works (a flow of 2–5 boxes) and the problems worth telling. Same rules as the README: every claim true in the code and the history, plain sentences, no invented numbers. For a team project, check `git log --author` and say only what the user's own part was; ask if it's unclear. `color` is the app's own brand color, lightened if needed so it reads on a dark page.

Screens name raw captures, since the portfolio frames them in its own style: capture with `"keepRaw": true` so `.shipshape/raw/<page>-desktop.png` and `-mobile.png` stay. Then run `node "$SKILL/scripts/showcase.mjs" .` and fix every problem it lists, privacy findings included: the text goes on a public page. The file stays in `.shipshape/` (not committed); the portfolio imports it from there.

## Refresh

When the user asks to refresh the screenshots (the app changed, the README already came from Shipshape and `.shipshape/capture.json` exists):

1. Run `capture.mjs` with the existing config (`--only=` for just the pages that changed). Look at every image and the `privacy` list as in step 4.
   If the README has a film and `.shipshape/film/` is still there, run `film.mjs cut` and `sheet`, fix what moved, and render again. If the folder is gone and the film shows an old UI, plan a new one.
2. Don't rewrite the README. Check that every image it links still exists and still matches its alt text; fix only lines that are now wrong (a renamed tab, a feature that's gone).
3. Deliver as in step 7 on a branch like `shipshape/refresh`, with a short PR body listing which images changed.

If there's no `.shipshape/capture.json`, do a normal run instead.

## Non-web projects
- **CLI / terminal tools:** skip `capture.mjs`. If `vhs` is installed, write a `.tape` file and record a terminal GIF. If the tool can export its own output (Rich and Textual apps have `--export-svg`), export with `COLUMNS` set (off a terminal it defaults to 80 and clips), render the SVG to PNG with Playwright, crop off its own window chrome and frame it with `keepRaw`. Otherwise, use a short "Usage" section with real command output that you ran.
- **Scripts and ML pipelines that write images** (OpenCV, PyTorch): write a render script in `.shipshape/` that calls the repo's own functions on its sample input and saves each stage, plus a small static page in `.shipshape/site/` that lays them out with ids on every part. Serve it with `python3 -m http.server <port> --bind localhost --directory .shipshape/site` as `start`: that gives pages, labeled close-ups and a film like a web app. Read the ground truth by hand where you can, and say so in the README.
- **Libraries:** no screenshots. Lead with a 5–10 line usage example that actually runs, then the API. `check.mjs` reports `kind: "library"` and scores code examples instead of images, with no demo or diagram expected. Run the README's examples (against a small local server in `.shipshape/` if they make requests). A long, accurate README gets targeted edits, not a rewrite.
- **Mobile / native apps:** an Expo app with `react-native-web` can be captured like a web app with `expo start --web`: `desktop: false` on every page, and a phone-sized `demoViewport` (the hero becomes a row of phones and the GIF 400 px on their own). Lists scroll inside a view, so `scroll` steps do nothing (click or `scrollTo` instead), and screens left in the navigation stack stay in the page, so wait on text with `>> visible=true`. Say in the README that the images are the web build. Otherwise ask the user for screenshots, or use the iOS Simulator if available. Frame them by pointing `pages` at nothing and dropping the images into `.shipshape/raw/<name>-mobile.png`, then run capture with `"keepRaw": true`, `"pages": [{"name": "<name>", "desktop": false}]` and no `start`.
- **Browser extensions:** Playwright's Chromium no longer runs Manifest V2, and a loaded extension's popup can't be screenshotted on its own. Serve the extension folder with a small local server that injects, before each page's own scripts, a fake `chrome.*` (i18n from `_locales/en/messages.json`, tabs/storage calling back with sample data) plus the real background modules, so `getBackgroundPage()` can return the page itself. Show the popup in an `<iframe>` over a made-up page and click into it with `iframe#popup >> internal:control=enter-frame >> <selector>`. Keep the harness in the repo (e.g. `tools/preview/`, its own commit) and say in the README that the screenshots come from it.
- **Desktop apps and games (Pygame, Swing, Tkinter, etc.):** don't screenshot the user's screen. Write a small render script in `.shipshape/` that loads the app's own code, fills it with made-up data, and draws each window or frame to a PNG off screen: Pygame with `SDL_VIDEODRIVER=dummy`, then `pygame.image.save`; Swing by calling the window builders, then `getRootPane().printAll()` into a `BufferedImage` scaled 2x so text stays sharp. Windows can be resized before drawing so they fit a README. If the app has a server, start the real one in a scratch folder and create the sample data through it, which also proves it runs. Save the images as `.shipshape/raw/<name>-desktop.png` and frame them with `"keepRaw": true`, `"pages": [{"name": "<name>", "desktop": false, "mobile": false}]`, no `start`, and `theme.displayUrl` set to the app's name (it becomes the window title). A recording in the repo (like a gameplay video) can be cut into the demo GIF with ffmpeg. Capture reads these stills with OCR, which is a net and not a guarantee, so only use data you made up. Images that never go through capture (a gameplay clip's frames, screenshots the user sent): `node "$SKILL/scripts/ocr.mjs" <files or folders> --config .shipshape/capture.json`.

# Changelog

## 0.9.1 (2026-12-31)

A smaller first install and a shorter README.

**Worth knowing:** the first run after updating installs Shipshape's packages again, now 41 MB instead of 233 MB.

### Changed
- The README is about a quarter of its old length, with the install commands at the top. The details on each script, the tested stacks, and the plain skill install moved to `docs/how-it-works.md`.
- **The first run installs 41 MB of packages instead of 233 MB**, and downloads about half as much. With headless Chromium that's about 250 MB in all, down from about 440. Diagrams are drawn with Mermaid's own smaller build (`@mermaid-js/tiny`, same version), and `trim.mjs` deletes the OCR engines and data that never load. The smaller build has no mindmaps, `architecture-beta` diagrams or math, which Shipshape doesn't ask for; its other diagrams come out the same.

## 0.9.0 (2026-12-21)

Shipshape no longer grades its own README, and the privacy scan reads the text inside images. Plus fixes from running v0.8.0 on 13 of my own repos.

**Worth knowing:** the first run after updating installs Shipshape's packages again, now with OCR (about 230 MB in all, 58 MB of it new). A full run also uses more of your Claude usage than before: two grading agents now read the repo, and one end-to-end test with a demo film came to about $9.

### Added
- **A separate agent grades the judgment items.** About 40 of the 100 points are judgment calls, and the session that wrote the README used to grade them. Now a fresh agent does, before and after, from one brief (`reference/grading.md`), without being told what changed. The report says who graded, and that the score is about how the repo presents itself, not how good the software is.
- **The privacy scan reads the text inside images.** `ocr.mjs` runs Tesseract on your machine over every screenshot, close-up, film cutout, and about one demo frame a second, and feeds the text to the same checks as the page text. That covers chart numbers, text in photos, and stills from desktop apps and games. `doctor.mjs --fix` installs it.
- **End-to-end runs are checked against the rules.** `evals/assert.mjs` reads a run's logs and the repo it left behind: the plan check came first, nothing was pushed, no hook was skipped, the work is on its own branch, every README image is committed, and no privacy findings are left. `evals/e2e.sh` runs it after each turn.

### Changed
- `SKILL.md` is about a fifth shorter. Sample mode, projects that aren't web apps, and case studies moved to `reference/` files that a run reads only when it needs them.
- `LESSONS.md` is grouped by stack, so a run reads its own sections. Lessons that were already fixed moved to `docs/lessons-history.md`.
- The benchmark repos were scored again with the current `check.mjs`. Their scores didn't change.
- README, gallery, and social card: new heroes for my six apps, and their scores from the separate grader. They're 83–91, where their own runs had given 90–95.

### Fixed
- `ocr.mjs` reads an animated WebP or GIF (a README's `demo.webp`) one frame a second. Before, Tesseract crashed on it and stopped the whole scan.
- The image scan no longer reads a social handle ("IG @sample.dj") as an email, or joins a time and the next line into a street address.
- `check.mjs` sees Spring's `${NAME}` in `application.properties` and `.yml`, and `System.getenv` in Java, as env vars.
- Hero images could end in a pale line along the bottom edge.
- Screens drawn by a script, like a Swing or Pygame app's, can be the hero again.
- `check.mjs` catches an email account's password written into mail code.
- `check.mjs` counts Django's `tests.py` as tests, scores JUnit files by the tests in them, and counts images sized in percent.
- `FILM.md`: which selectors work inside a cutout, and what `letters()` measures from. New lessons from class projects, a game and a Swing app.
- `capture.mjs` warns when `hero.png` shows the same screen as a page screenshot, and names the file to delete.
- `film.mjs` no longer stops with "source image cannot be decoded" when `cuts.mjs` keeps its own data on `boxes`.
- `SKILL.md`: how to show a script or ML pipeline that has no UI, with a render script and a small local page. New lessons from a PyTorch pipeline and a Windows-only WinForms app.

## 0.8.0 (2026-12-12)

Feature close-ups: one part of the app at a time, big enough to read, with labels that say what it does.

### Added
- **Feature close-ups.** `"features"` in `capture.json` makes an image of one part of the app with short labels pointing at the real elements in it, instead of a whole page whose text is too small to read. The crop is taken at 4x and sits on the app's own background, and the labels use the app's own font and color.
- **Labels place themselves.** Each one goes on the side where its line crosses the least, they share a side when they can so the app isn't squeezed between them, and an outline stays clear of the words next to it. `side` overrides it.
- **Clean crops.** Fixed bars and chat bubbles are kept out, `height` fades out something long, and the privacy scan reads what the close-up shows.
- **Warnings for close-ups that won't work:** text that will be too small, a mostly empty image, long labels, and a line that runs over other content. One that can't be taken is a warning too, and doesn't stop the run.
- `--only` and `--frame-only` work on features. The README template uses close-ups under **Features**.

### Fixed
- **Demo films play at full speed in Safari and on iPhones.** They played at about a quarter of their speed and kept slowing down, because each frame of an animated WebP takes Safari longer to decode than the one before. `film.mjs render` now also writes `demo.avif` (Shipshape's own film went from 7.1 MB to 1.7 MB), and the README template shows it in a `<picture>` with the WebP for older browsers. Needs an ffmpeg with an AV1 encoder; without one it warns. To fix a README made with 0.7.0, render the film again and use the new markup.
- A page's `waitFor` can sit behind its `before` steps, like a page after a login. It used to time out.

## 0.7.0 (2026-12-12)

Demo films made from the app's real UI, and images in each app's own color.

### Added
- **Demo films.** New `film.mjs` and a guide, `FILM.md`: the demo is now a film of 8–13 seconds with 3 or 4 shots, planned around what the app does and made from sharp cutouts of its real UI, instead of a screen recording. `film.mjs cut` takes the cutouts (and the app's fonts) with sample data and the privacy scan, `sheet` draws the film as one image and warns about overlaps, empty moments, freezes, soft cutouts, unreadable headlines and a loop that jumps, and `render` writes `docs/readme/demo.webp` and a 1080p60 MP4. The plain recording stays for apps that don't suit a film.
- **Animated WebP without extra tools.** Full color at 30 fps for about a third of a GIF's size. Every frame is stored whole, since encoders that reuse parts of earlier frames left visible blocks in dark areas. `check.mjs` counts an animated WebP as a demo.
- `capture.mjs --frame-only` re-frames the last raw screenshots without starting the app, for a new look or theme.
- **A row of phones for phone-first apps.** When the hero page has no desktop shot, the hero and social card show up to three framed phones instead of a browser window with empty sides. `"hero": { "phones": [...] }` picks the pages.
- **Diagram previews.** `diagram.mjs` also writes `.shipshape/<name>-preview.png`, both themes side by side as GitHub shows them, so a tangled layout is caught by looking at one image.
- **Sample client: jsonb paths and related rows.** `col->key` works in selects, filters and order, and embedded selects (`asset:assets(title)`, `table!fk(cols)`) join the related rows. `SKILL.md` now covers stubbing file storage and making made-up posters and clips.

### Changed
- Shipshape's own README opens with a demo film instead of the before/after image, which moved under **Why**. The old 20-second GIF and the script that drew it are gone.
- The gallery and social card are redrawn from screens with a sample name and `localhost` in the address bar.
- `film.mjs cut` measures inside frames (`"iframe >> li"`) and has `letters()` for typing shots. `sheet` reminds you that its checks miss most mistakes.
- Starting the app, running steps and the privacy scan moved from `capture.mjs` to `app.mjs`, shared with `film.mjs`.
- **No more shared violet/teal backdrop.** The hero and social card sit on a deep shade of the app's own color, read from its button, nav bar and link colors (a map or photo fooled a pixel count), with the screenshot's pixels as a fallback. `theme.accent` sets it by hand. Inline screenshots have no backdrop, just the window with a thin border; `theme.inlineBackdrop: true` brings it back.
- **The browser frame matches the page:** light chrome around a light page, dark around a dark one.
- **Architecture diagrams are images.** New `diagram.mjs` draws a Mermaid diagram as light and dark SVGs in the app's color, with rounded boxes and labels the lines don't cross, shown with `<picture>`. GitHub puts pan and zoom controls on every ```` ```mermaid ```` block; images have none. Mermaid is now a dependency, and `doctor.mjs --fix` installs it. 9 new tests for the color helpers (`look.mjs`). Shipshape's own README diagram is drawn this way now.
- **Shipshape's own images match.** The README gallery, social card and plugin icon sit on Shipshape's green instead of the violet/teal gradient, and the gallery shows the repos' new heroes.

### Fixed
- Phone-sized demos default to a 400 px GIF (was 960): a 520 px phone demo came out 7.4 MB. The size warning also names videos playing in the page.
- Plain inline screenshots are saved with real transparency. They came out with white corners around the window and phone frames, which showed on GitHub in dark mode.
- Failures that said the wrong thing or nothing at all, from a full run on a Django CMS: an app error page (500, 404) is now reported as one, with the server log minus routine requests, instead of after 30 s as a missing element. A failed step names itself and its page. `click`, `hover`, `type`, `fill` and `if` use the first match that's showing, not a hidden copy. `scrollTo` scrolls boxes inside the page too, and warns when it can't. The film's `open()` keeps transitions short instead of off, since some menus wire up their buttons when a transition ends.
- `check.mjs` says when a secret is only on another branch, reports `scoreWithoutCap` next to the capped 40, and counts "Known limits" as a limits section.

## 0.6.0 (2026-12-10)

CI, portfolio case studies, and five new kinds of repo.

### Added
- **Case studies.** Shipshape can write `.shipshape/showcase.json` for a portfolio site (format in `templates/showcase.example.json`), and `showcase.mjs` checks it: required fields, the raw screens and demo it names, and a privacy scan of every line of text. 7 new tests.
- **CI, if you want it.** When a repo has no CI, the plan now offers a GitHub Actions workflow. New `ci.mjs` finds the repo's own install, lint, type check, test and build commands (Node, Python, Java; root or app folders), runs each in a fresh clone with no `.env` files and a minimal environment, and writes `.github/workflows/ci.yml` with only the steps that passed, plus a README badge. Failures come back as findings with the reason. A failure on an older Python or Java than CI uses is marked unsure instead of dropped. 12 new tests.
- Python test steps only go in when a test file has an actual test. Django's empty starter `tests.py` ran 0 tests on a real repo and still went green.
- A 20-second demo of a real run (Listening Hub) in the README, and an MP4 for posts. `docs/brand/demo.mjs` rebuilds it, frame by frame.
- **Browser extensions, Expo apps and CLIs.** `SKILL.md` covers capturing an extension through a preview page with a fake `chrome.*` API, an Expo app through its web build in phone frames, and a CLI from its own `--export-svg` output when `vhs` isn't installed.
- `check.mjs` reports what kind of repo it is (`web app`, `mobile app`, `cli`, `library`).

### Changed
- README: each of my repos' score with CI (81–90), the college projects it ran on, `ci.mjs` and `showcase.mjs` in the diagram, and the end-to-end evals.

### Fixed
- **Libraries are scored on code examples**, not screenshots, and aren't asked for a demo GIF, a diagram or a live link. A well-documented library lost about 13 points before.
- **A template's committed `.env` of placeholders** (`my-secret-key`, a public demo API URL) no longer caps the score at 40. Real-looking values in secret-sounding names, and URLs with a password, still do.
- **Framework debug pages are never saved.** A Django debug page was saved as a screenshot, and its environment dump showed a personal email. `capture.mjs` now skips Django, Werkzeug, Rails and Laravel debug pages, warns on HTTP errors, and names the page when `waitFor` times out.
- `ci.mjs` upgrades pip in the venvs it makes, so a Poetry project installs and its tests run on Python 3.9, and it reads `poetry.lock`.
- `evals/e2e.sh` loads a copy of the plugin without `.git`, so runs in parallel can't commit to or switch the branch of the Shipshape checkout.

## 0.5.0 (2026-12-08)

An honest score. The old one added up checkboxes, so any repo with the basics got 100, and Excalidraw got 59.

### Changed
- **The score is now five areas of 20 points:** first impression, shows the work, easy to run, engineering and depth. Items are graded in levels, not pass/fail. `check.mjs` measures about 60 points; Claude grades the judgment calls (is the pitch clear, are the screenshots good, does it run from the README alone, are the decisions explained) against written guides, citing evidence, and passes them back with `--review`.
- **Safety is a gate, not points:** secrets in the history, secret files, `.gitignore` and committed dependencies. A real leak caps the score at 40.
- **Benchmarks:** `benchmarks.json` holds pinned public repos scored the same way (Documenso 88, Uptime Kuma 81, create-t3-app 76, Novel 75, Excalidraw 73, Screenity 67, Taxonomy 45). The report compares each area with strong personal projects and the best in class. `evals/benchmarks.sh` rebuilds them from stored reviews.
- **Advice:** the three changes worth the most points, each with the fix, after anything unsafe.
- My six repos, re-scored: 19–46 before their runs, 75–85 after. The README and gallery show those numbers instead of "100".
- A new README image: one repo's README before and after a run, with five more repos below, plus a 1280×640 social preview. `docs/brand/gallery.mjs` rebuilds both.

### Fixed
- Keys meant for browser code (Firebase in a `VITE_` or `NEXT_PUBLIC_` variable) are low severity, and an env file with only such variables isn't a secret file.
- Keys and certificates in tests, docs and examples, key-header placeholders, and AWS's documented example key no longer block publishing; they're listed as "possible" for a look.
- The install steps say how to get `ffmpeg` on Linux too.

### Added
- Tests and the evals run on Linux in GitHub Actions for every change, with the eval screenshots kept as an artifact.
- A "Works with" section in the README: the stacks it has run on, what you need, and its limits.
- An issue form for "Shipshape got stuck on my repo", linked from the README and from the suggestions a plugin install gives.

## 0.4.0 (2026-12-08)

Tested end to end as a new user, on a SvelteKit app and a Next.js monorepo it had never seen.

### Added
- Apps on several hosts work in one config: pages take their own `baseUrl` and `displayUrl`, and the flow's `goto` takes full URLs. `"hero": false` skips the hero and social card.
- `evals/e2e.sh`: runs the whole skill in a headless Claude Code session with only this plugin loaded.
- The sample-mode template has `auth.getSession`, and notes the dev-mode check for SvelteKit and Vite.
- `SKILL.md` covers monorepos (`start.cwd`) and building before dev mode when a feature reads build output.

### Changed
- The demo loads each page in the flow once before recording, so dev servers have compiled them and the GIF shows no stale screens.
- Shipshape asks before skipping a repo's commit hooks.

### Fixed
- `check.mjs` sees SvelteKit's `$env/static` and `$env/dynamic` env vars.
- The privacy scan lets published test card numbers through (Stripe's 4242 4242 4242 4242 and others).
- The sample-mode client's `.single()` errors unless exactly one row matches, like Supabase.

## 0.3.0 (2026-12-08)

A smoother first run, and tested on stacks it wasn't built for.

### Added
- `doctor.mjs`: a preflight check for Node, Playwright, Chromium, ffmpeg, git, the GitHub CLI and uncommitted changes. `--fix` installs Playwright and headless Chromium into the skill folder.
- A plan check: before it starts your app, Shipshape tells you how it will run it, which pages it will capture, what the demo does and what it will change, and waits for your yes.
- `evals/`: three public repos (Vite + Vue, a static Astro blog, a Flask app with a login) pinned to a commit, with `evals/run.sh` to run the capture on all of them.
- Tests for `check.mjs`.
- A plugin icon.

### Changed
- The first-run install is about 210 MB instead of 586 MB: only Chromium's headless build, which is what runs anyway.
- The score says when it skipped the GitHub checks and why (no `gh`, no GitHub remote, not signed in).
- `SKILL.md` covers package managers (pnpm and yarn through npx), foreground start commands, `build && preview` for static sites, and seeded logins for Flask, Django and Rails apps.
- Vue and Nuxt DevTools, Astro's toolbar, the Svelte inspector and TanStack Query devtools are hidden in captures, along with the Next.js and Vite overlays.
- Installed as a plugin, the self-improvement step suggests fixes instead of editing the skill.

### Fixed
- A start command that sends its server to the background (Astro 7 does this for AI agents) now gets a clear error saying how to stop it, instead of "server exited early".
- The port check covers IPv6, so it sees servers that listen only on `::1`.
- A scroll step that doesn't move the page now gets a warning.
- The env var check no longer flags Vite and Astro built-ins, or env vars set in tests.

## 0.2.0 (2026-12-07)

### Added
- Privacy scan: the text of every screenshot and demo step is checked for emails, phone numbers, card numbers, addresses, ID numbers, tokens and health terms.
- Sample-mode recipe and an in-memory Supabase client template, for apps that can't be shown without made-up data.
- Refresh mode: `--only=<pages>` and `--no-demo` retake just what changed; `--demo-only` remakes just the GIF.
- Flow steps: `if`/`then`, `fill`, `select` and `upload`. `reducedMotion` for pages with ambient animation.
- Self-improvement: after each run, Shipshape fixes small generic problems in itself and keeps the rest in `LESSONS.md`.
- The secrets scan reports Mapbox tokens.
- `SKILL.md` covers desktop apps and games.

### Changed
- Sharper, smoother demo GIFs: recorded with Chrome's screencast at 2x with each frame's real timing, encoded at 960px and 20 fps (15 or 12 if it would pass 8 MB).
- The server log goes to `.shipshape/server.log`.
- The check flags committed dependencies (node_modules, virtualenvs, vendor) and knows more run commands (Maven, Gradle, Java and others).

### Fixed
- `check.mjs` reads the repo `origin` points to, not `gh`'s default remote, which in a copy of a team project was often the team's repo.
- The social preview image isn't scored on private repos, where GitHub hides the setting.
- Fewer false positives for env vars, run instructions and homepage links.

## 0.1.0 (2026-12-06)

First version: `capture.mjs` (framed screenshots on desktop and phone, hero image, social preview card, demo GIF and MP4), `check.mjs` (0–100 repo score and a secrets scan of the full git history) and the `SKILL.md` playbook.

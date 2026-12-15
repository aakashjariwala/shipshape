# Lessons

What past runs taught Shipshape that isn't in `SKILL.md` or the scripts yet. Read it before planning a capture. Step 8 of `SKILL.md` says how to add to it.

Rules for this file:
- One line per lesson: what went wrong or took too long, then what to do instead.
- Generic only. No repo names, people, URLs, emails or anything from the user's data. This file ships with the skill.
- When a lesson comes up a second time, move it into `SKILL.md` or fix it in a script, then move its line to Promoted. Keep this file under about 40 lines.

## Open lessons

- Ambient animation (drifting glows, shimmer, animated gradients) changes every pixel of every frame and bloats the GIF past 8 MB. Turn on `reducedMotion` before cutting the flow.
- On light UIs, gifski leaves faint outlines of earlier screens between cuts. That's why `makeGif` uses ffmpeg with one palette and bayer dithering. Don't switch encoders without comparing frames on a light and a dark app.
- Close-ups and a film of a desktop app: have the render script also write every component's text and position (`SwingUtilities.convertRectangle`) to a JSON file. Build the label targets and `parts/boxes.js` from it, instead of measuring images by hand, and draw at 4x for close-ups and 6x for the film.
- Drawing a desktop app at its smallest window size shows layouts that get cut off, which the default size hides.
- A box or border that looks like a capture artifact is often the app's own card. Check the live page before "fixing" it.
- Old Java projects: Maven or Gradle wrappers often fail on a current JDK, so try `javac` on the sources first; and on macOS `/usr/bin/java` is a stub that can hang a build, so set `JAVA_HOME` to a real JDK for every Java command.
- A course or hackathon repo usually has teammates. Credit everyone in the README and say which part the user built; ask if `git log` doesn't make it clear.
- For a machine learning project, the strongest visual is the model's output drawn over its input next to the ground truth (e.g. a predicted position against the real one). Read predictions from the agent's own state in a recorder script under `.shipshape/`, and pick the clip by measured accuracy rather than by eye, then say in the README where it does worse.
- An image model that's near-perfect on its dataset and poor on real input: put one of the pipeline's own crops next to a training image before guessing. A flipped polarity (white on black against black on white), a different crop or a cut-off part often explains it, and a one-line test of the fix gives the README a measured "what's next".
- A Python package whose arm64 macOS wheel fails to import (missing symbols) often works as the Intel wheel under Rosetta: `arch -x86_64 /usr/bin/python3 -m venv`, with `torch==2.2.2` (the last Intel-Mac build) and `numpy<2`. Note it in the README's run section.
- Old course projects ship without results. Run the repo's own grader or eval script and report the numbers (and that runs aren't deterministic, if so) instead of describing how well it works.
- Sample data that counts back from now leaves today nearly empty in a run after midnight. Set the app's time zone in `start.env` to one where it's still evening.
- `ci.mjs` makes a job for every app folder it finds, including untouched starters (a create-react-app scaffold with one commit that the app never uses). Check each folder's `git log` and leave boilerplate out of CI.
- GitHub's push protection blocks a push when a commit adds a file that contains a token, even a public one the commit didn't touch. Don't ask the user to bypass it: move the value to an env var in a new commit, reorder it before the commits that touch that file, then check that no pushed commit's files still contain it.
- The browser frame appends `path` to `displayUrl`, so a page with a long hash or query shows it all. Give that page an absolute URL as `path` (absolute paths aren't appended) and the short address you want as its `displayUrl`.
- A click on a nav link can hit a hidden duplicate first (the mobile menu's copy), then time out on "not visible". Add `:visible` to the selector (`a[href='/x/']:visible`).
- A fresh venv for an older Python app can pull newer transitive deps than its era (e.g. an image library that dropped an encoder), and every page 500s. Pin the older versions in the throwaway venv, clear any half-built cache rows, and put the workaround in the README's run section. If pinning the encoder doesn't help, pin the library that calls it. Tell the user: a fresh install from their README is probably broken too
- Seeded demo data ages: "3 years ago" on every row looks abandoned. Shift the dates to now in the throwaway database, and say so
- To check a demo, pull frames from the MP4 by time (`ffmpeg -ss`), not every Nth frame: frames pile up during loading spinners, so a sample by count shows mostly those.
- Dev servers can rewrite generated files that are tracked (type declarations, route trees). Check `git status` before committing and revert what the server wrote.
- Check that the default branch still holds a buildable project before planning: a cleanup commit can delete the real project folder and leave a solution or manifest pointing at nothing. Restore the files from history in their own commit, without committed build output, and say so first in the report.
- A Windows-only desktop app (WinForms, WPF on .NET Framework) can't run on macOS. The honest route to screenshots is a render harness on a `windows-latest` Actions runner in a fork (`DrawToBitmap` per tab, made-up rows in a throwaway database); that's outward-facing, so offer it in the plan. Without it, frame only the screenshots already in the repo.
- A still that already has its own OS title bar gets a second window frame from capture. Crop the title bar off the raw image first (`ffmpeg -vf crop=iw:ih-<bar>:0:<bar>`).
- In Mermaid labels, a Windows path's backslashes render doubled and the long word wraps mid-name. Describe the location in words ("in the AppData folder") and keep the path for the README text.
- `run.commands` only counts commands in a code block, so a project run from an IDE (open the solution, press F5) loses it even with complete steps. Don't invent CLI commands nobody ran to earn it; say why it's missing in the report.
- A repo that imports a module it doesn't contain: search the owner's other repos (`gh search code "<function name>"`) before calling it broken. Bring the module in as its own commit, only with the user's yes, and check its API against the calls (an older copy can return something different).
- A script project where `ci.mjs` finds nothing but install: a smoke step that runs the main script on a sample input from the repo and greps its output is still a real check. Run its steps locally first. For PyTorch, install from the CPU wheel index, or CI spends minutes pulling CUDA.

## Promoted (kept short, for history)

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
  - `check.mjs` doesn't see Spring's `${DB_PASSWORD}` in `application.properties`, so it says no env vars are used.
  - JUnit 4 classes are skipped silently when the project only runs JUnit 5. Compare the number of test classes with the number that ran.
  - On macOS, `./mvnw` without `JAVA_HOME` can hang at full CPU on the `/usr/bin/java` stub. Set `JAVA_HOME` first.
  - Open a few pages signed out as well: that's how missing access checks show up, and the README should say so.
  - Before testing an app that sends email, empty its mail login so nothing real goes out.

# Lessons

What past runs taught Shipshape that isn't in `SKILL.md` or the scripts yet. Read it before planning a capture. Step 8 of `SKILL.md` says how to add to it.

Rules for this file:
- One line per lesson: what went wrong or took too long, then what to do instead.
- Generic only. No repo names, people, URLs, emails or anything from the user's data. This file ships with the skill.
- When a lesson comes up a second time, move it into `SKILL.md` or fix it in a script, then move its line to Promoted. Keep this file under about 40 lines.

## Open lessons

- Ambient animation (drifting glows, shimmer, animated gradients) changes every pixel of every frame and bloats the GIF past 8 MB. Turn on `reducedMotion` before cutting the flow.
- On light UIs, gifski leaves faint outlines of earlier screens between cuts. That's why `makeGif` uses ffmpeg with one palette and bayer dithering. Don't switch encoders without comparing frames on a light and a dark app.
- A box or border that looks like a capture artifact is often the app's own card. Check the live page before "fixing" it.
- Old Java projects often build with Maven or Gradle wrappers that no longer run on a current JDK. Try `javac` on the sources directly before upgrading the build.
- A course or hackathon repo usually has teammates. Credit everyone in the README and say which part the user built; ask if `git log` doesn't make it clear.
- GitHub's push protection blocks a push when a commit adds a file that contains a token, even a public one the commit didn't touch. Don't ask the user to bypass it: move the value to an env var in a new commit, reorder it before the commits that touch that file, then check that no pushed commit's files still contain it.
- On macOS, `/usr/bin/java` is a stub that can hang a Maven build. Set `JAVA_HOME` to a real JDK (e.g. Homebrew's `openjdk@17`) for every Java command, not just the server start.

## Promoted (kept short, for history)

- 2026-12-07 (trial runs on unseen Vite/Vue, Astro and Flask repos):
  - `astro dev` sent itself to the background and the run failed with "server exited early". `capture.mjs` now says what happened and how to stop it; `SKILL.md` step 3 covers foreground commands, `build && preview` for static sites, package managers and seeded logins for server-rendered apps.
  - `astro preview` listens on `::1` only, so the IPv4 port check missed it. `capture.mjs` now checks both.
  - Vue DevTools and Astro's toolbar showed in screenshots. Both are now hidden with the other dev overlays (plus Nuxt, Svelte inspector, TanStack Query).
  - A scroll on a page too short to scroll left a still stretch in the GIF. `capture.mjs` now warns about it.
  - A slow scroll over a text-heavy page pushed the GIF past 8 MB. The size warning now names that cause.
  - `check.mjs` flagged Vite and Astro built-ins (`BASE_URL`, `MODE`, `DEV`, `PROD`, `SSR`, `SITE`) as undocumented env vars. They're now treated as standard.

- 2026-12-07: in a copy of a team project, `check.mjs` scored the team's original repo, because gh's default remote was `upstream`. It now reads the repo `origin` points to. Pass `-R owner/repo` to every `gh` command in such repos.
- 2026-12-07: `check.mjs` missed a Mapbox token that GitHub then blocked. It now reports Mapbox tokens (public ones as low).
- 2026-12-07: a demo flow broke when a button's text changed. `SKILL.md` step 3 now says to click by `href`, id or `data-*`.
- 2026-12-07: `--demo-only` deleted `.shipshape/raw/`. Fixed in `capture.mjs`.
- 2026-12-07: choppy, soft GIFs. Recording moved to Chrome's screencast at 2x with real frame timing; GIF defaults are now 960px and 20 fps.
- 2026-12-06: `127.0.0.1` as `baseUrl` stopped Next.js dev from hydrating. `SKILL.md` step 3 now says to use `localhost`.

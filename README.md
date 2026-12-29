<div align="center">

# Shipshape

**A Claude Code skill that makes a repo portfolio-ready.** It runs your app with sample data, captures framed screenshots, a hero image, a social preview card and a short demo film, writes a README that shows the project off, and checks that nothing personal or secret goes public with it.

[![Test](https://github.com/aakashjariwala/shipshape/actions/workflows/test.yml/badge.svg)](https://github.com/aakashjariwala/shipshape/actions/workflows/test.yml)

[What you get](#what-you-get) · [Safe by default](#safe-by-default) · [Works with](#works-with) · [Install](#install) · [Use](#use) · [How it works](#how-it-works) · [Changelog](CHANGELOG.md)

<picture>
  <source type="image/avif" srcset="docs/demo.avif">
  <img src="docs/demo.webp" alt="Six plain repos on a dark wall, scoring 19 to 46. The camera lands on a bakery's repo and /shipshape runs. Its text-only README opens, and a hero image, screenshots, phone shots and a diagram drop into place while its score climbs from 46 to 80. The camera pulls back as the other five repos turn over to show their new images, with scores of 75 to 85." width="100%">
</picture>

<sub>Six of my repos, with their real before and after scores from the README alone. The apps run on sample data, and the bakery's READMEs are trimmed and rearranged to fit.</sub>

</div>

## Why

Lots of tools write a README with AI, and Claude Code can do that from one prompt. The part that takes real time is the visuals: getting the app running without your real data, taking clean screenshots on desktop and phone, recording a short demo, and making sure the repo is safe to make public. Shipshape does that part.

I built it for my own repos, where all my best work was private and half of it had no README. These are six of them, every PR reviewed and merged.

<img src="docs/gallery.jpg" alt="Listening Hub's README before a Shipshape run (setup steps only, repo score 35) next to after (title, pitch, badges and a desktop and phone screenshot, score 86), with five more of my repos below, each going from 19–46 to 83–91" width="100%">

| Repo | Before | After the first README | Now |
|---|---|---|---|
| Listening Hub (Spotify stats) | 19-line text README · score 35 | screenshots, demo GIF, diagram · **83** | **86** |
| Money Hub (personal finance) | no README · score 23 | sample mode with a year of made-up money · **82** | **88** |
| Wellness Hub (health and workouts) | 29-line text README · score 39 | sample mode, real health export untracked · **85** | **89** |
| Life Hub (to-dos from Obsidian) | no README · score 19 | sample mode with made-up tasks · **80** | **89** |
| Common Crumb (bakery pre-orders) | text-only README · score 46 | demo-data script for storefront and admin · **80** | **91** |
| Portfolio site | `create-next-app` boilerplate · score 24 | real README, Next.js security update · **75** | **83** |

The README alone took them to 75–85. The rest came from CI that runs each repo's own checks, then a second run with v0.8 in December 2026: labeled close-ups, a demo film, and text about why each one is built the way it is. All six score 83–91 now, graded in December 2026 by a separate agent that read only the repo; their own runs had given them 90–95. The two earlier columns are from those runs, which graded themselves. For scale: polished solo projects like [Novel](https://github.com/steven-tey/novel) and [Screenity](https://github.com/alyssaxuu/screenity) score 67–75, and the best repo in the benchmark set, [Documenso](https://github.com/documenso/documenso), scores 88.

It has also run on my six college projects, in stacks a long way from Next.js: React with Express + MongoDB, React with Firebase, Spring Boot with JSP, Django, Java Swing and Pygame. All six READMEs are merged and live.

## What you get

- **Real screenshots, not mockups.** Playwright drives your app on desktop and phone, then puts each shot in a browser or phone frame that matches the page, light or dark. The hero image and social card sit on a deep shade of your app's own color, read from its buttons and nav bar, so your repos don't all share one gradient.
- **Close-ups of the features that matter.** One part of the app at a time, sharp and on its own background, with short labels pointing at the real elements in it. They stay readable on a phone, where a whole page doesn't.
- **A short demo film**, not a screen recording: 3 or 4 shots planned around what your app does, made from sharp pieces of its real UI, with a headline for each. It plays in the README on its own and comes as a 1080p MP4 for LinkedIn or X. Apps that don't suit one get a plain recording as a GIF.
- **A social preview card** (1280×640) for when the repo link gets shared.
- **A README** with a pitch, features next to their screenshots, an architecture diagram, setup steps and an env var table, each claim checked against the code. The diagram is drawn from Mermaid as light and dark SVGs in your app's color, so GitHub shows it without its pan and zoom controls.
- **An honest score (0–100)** before and after, in five areas of 20: first impression, shows the work, easy to run, engineering, and depth. The script measures what it can (about 60 points) and a separate Claude agent grades the rest against a written guide, citing evidence for each grade. It isn't told what changed, so the session that wrote your README never scores its own work. The number is about how the repo presents itself, not how good the software is. You see how you compare with [pinned benchmark repos](skills/shipshape/benchmarks.json) and the three changes worth the most points. A README run usually lands a repo in the 70s or low 80s. Past that takes tests, CI and the reasons behind the build.
- **CI, if you want it.** If the repo has none, it offers a GitHub Actions workflow that runs your own lint, type check, test and build commands on every push. Each one is tried first in a fresh clone with no `.env` files, and only the ones that pass go in, so the badge starts green. Anything that fails is reported with the reason.
- **A case study for your portfolio.** It writes `.shipshape/showcase.json`: the pitch, facts, stack, features, how it works and the problems worth telling, pointing at the raw screens and demo it captured. Your portfolio site turns that into a page. `showcase.mjs` checks it first, including a privacy scan of the text.
- **A safety check**, separate from the score: secrets in the **full git history**, committed `.env` files and dependencies, `.gitignore`. A real leak caps the score at 40.
- **A sample mode, if your app needs one.** Apps that read from a database can't be screenshotted honestly without showing real rows. Shipshape adds a mode that only turns on in local dev with no database keys, swaps the Supabase client for an in-memory one full of made-up data, and skips the login. It never turns on in production.
- **Refresh later.** When the app changes, ask Claude Code to refresh the screenshots. It retakes them with the same setup and leaves your README text alone.

## Safe by default

- **You see the plan first.** Before it starts your app, it tells you how it will run it, which pages it will capture, what the demo does and what it will change in the repo, and waits for your yes.
- **Never your real data.** It runs the app in sample mode, and refuses to screenshot a server it didn't start.
- **Every screenshot is scanned.** The text on each page and each demo step is checked for emails, phone numbers, card numbers and endings, street addresses, ID numbers, API tokens and health terms (medications, substances, diagnoses). Anything it finds has to be fixed before the images are used. Fictional values (`example.com`, `555` numbers) pass.
- **You stay in charge of GitHub.** It works on a new branch, never pushes to your default branch, never changes visibility, and asks before pushing or opening a PR.
- **Secrets stay hidden.** The history scan shows previews only, never full keys.

## Works with

Shipshape has run on these, start to finish:

| | Tested on |
|---|---|
| **Web apps** | Next.js (App Router, Supabase, a Turborepo monorepo), SvelteKit, Vite + Vue, Astro, React with Express + MongoDB or Firebase |
| **Server-rendered** | Flask, Django (a Wagtail CMS site), Spring Boot with JSP |
| **Mobile** | Expo with React Native Web (captured in phone frames from the web build) |
| **Browser extensions** | A Manifest V2 Chrome extension, through a preview page with a fake `chrome.*` API |
| **CLIs and libraries** | A Python CLI (its own SVG output, framed), an npm library (scored on code examples, not screenshots) |
| **Desktop and games** | Java Swing, Pygame (drawn off screen, never your desktop) |

- **You need** an app that runs locally, or a public demo with no personal data. Tools are under [Install](#install).
- **Systems:** macOS and Linux. Every change runs the tests and the [evals](evals/) on Linux. Windows is untested.
- **Apps that need a database or paid API to run** get a sample mode: made-up data, only in local dev. That's app code, so it's its own commit and only happens after you say yes.
- **Native mobile apps without a web build:** you supply the screenshots and Shipshape frames them. **CLIs** get framed screenshots of their own output, and **libraries** a usage example that runs.
- **One limit to know:** the privacy scan reads the text on each page and, with OCR that runs on your machine, the text inside every image. OCR can misread small or stylized text, and it can't see a face or a map pin. Claude looks at every image too, and you should before you publish.

Stuck on your repo? [Open an issue](https://github.com/aakashjariwala/shipshape/issues/new?template=stuck.yml) with what it said.

## Install

As a Claude Code plugin:

```
/plugin marketplace add aakashjariwala/shipshape
/plugin install shipshape@shipshape
```

Or as a plain skill:

```bash
git clone https://github.com/aakashjariwala/shipshape.git ~/Code/shipshape
ln -s ~/Code/shipshape/skills/shipshape ~/.claude/skills/shipshape
```

Needs Node 20+, git, and `ffmpeg` for the MP4 and GIF (`brew install ffmpeg` on macOS, `sudo apt install ffmpeg` on Debian or Ubuntu). The GitHub CLI (`gh`, signed in) is optional: without it the score skips the GitHub settings.

The first run installs about 440 MB: Playwright, Mermaid, and text recognition in the skill folder (about 230 MB), and headless Chromium in Playwright's shared cache (about 210 MB). To set up ahead of time, or to see what's missing:

```bash
node skills/shipshape/scripts/doctor.mjs . --fix
```

## Use

In any repo, ask Claude Code: `/shipshape`, or "make this repo portfolio-ready". It shows you a plan, waits for your yes, then takes about 20 minutes with a film, less without one. Later: "refresh the README screenshots".

The scripts also work on their own:

```bash
node skills/shipshape/scripts/check.mjs path/to/repo                    # safety + measured score, JSON
node skills/shipshape/scripts/check.mjs path/to/repo --review r.json    # with the grader's file: full score, advice
node skills/shipshape/scripts/capture.mjs .shipshape/capture.json       # screenshots, GIF, privacy scan
node skills/shipshape/scripts/capture.mjs .shipshape/capture.json --only=home --no-demo   # retake one page
node skills/shipshape/scripts/film.mjs cut|sheet|render                  # the demo film: cut UI pieces, check it, render it
node skills/shipshape/scripts/diagram.mjs docs/readme/architecture.mmd  # draw the diagram as light and dark SVGs
node skills/shipshape/scripts/ci.mjs path/to/repo --run --write         # try the checks, write a CI workflow
node skills/shipshape/scripts/showcase.mjs path/to/repo                 # check a case study before it goes on your portfolio
```

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/architecture-dark.svg">
  <img src="docs/architecture-light.svg" alt="How the parts connect: SKILL.md, the steps Claude follows, drives check.mjs (score and secret scan), the capture config, the README on a new branch, diagram.mjs, ci.mjs and showcase.mjs. The capture config feeds capture.mjs (screenshots, Playwright and ffmpeg) and film.mjs (the demo film), which both run privacy.mjs on every page and write the frames, hero, social card and film to docs/readme/.">
</picture>

<sub>Drawn by `diagram.mjs` from [`docs/architecture.mmd`](docs/architecture.mmd).</sub>

- **`SKILL.md`** is the playbook: preflight, check the repo, understand the project, plan the capture and check the plan with you, capture and look at every image, write the README, fix the cheap stuff, deliver on a branch, then improve itself.
- **`check.mjs`** scores the repo in five areas, takes a separate agent's grades for the judgment calls (`--review`), compares the result with `benchmarks.json` and lists the changes worth the most points. It also scans the full git history for secrets (Anthropic, OpenAI, Stripe, AWS, GitHub, Supabase service-role keys and more), and knows which keys are meant for browser code. Read-only.
- **`capture.mjs`** starts your app on a free port with env overrides that force sample data, screenshots each page on desktop (1440 wide, 2x) and phone (3x), hides dev overlays, frames everything, records the demo at 2x with each frame's real timing, and makes the GIF and MP4.
- **`film.mjs`** makes the demo film. Claude follows [`FILM.md`](skills/shipshape/FILM.md) to plan the shots, cut pieces of the UI out of the running app at up to 6x, and write one HTML page that draws the film at any moment `t`. The script warns about headlines over other things, empty moments, long freezes, soft pieces and a loop that jumps, then renders the frames to WebP and MP4.
- **`diagram.mjs`** draws a Mermaid diagram as two SVGs, for GitHub's light and dark themes, with rounded boxes and the app's color on the arrows, and prints the `<picture>` markup that shows the right one. **`look.mjs`** picks the app's color and the frame and diagram colors.
- **`ci.mjs`** finds the repo's install, lint, type check, test and build commands (Node with npm, pnpm, yarn or bun; Python with pip, uv or Django; Java with Maven or Gradle; at the root or in app folders like `frontend/`), runs each in a fresh clone, and writes a workflow with the ones that pass. It never overwrites an existing workflow.
- **`doctor.mjs`** checks the setup before a run (Node, Playwright, Chromium, ffmpeg, git, gh, uncommitted changes) and `--fix` installs the Playwright parts.
- **`privacy.mjs`** is the screenshot scan, and **`ocr.mjs`** reads the text inside each image for it. They, `check.mjs`, `ci.mjs`, `film.mjs`, `look.mjs` and `showcase.mjs` have tests (`npm test` in `skills/shipshape`).
- **`LESSONS.md`** is how it gets better with use. After each run, Claude fixes small, generic problems in the scripts or the playbook, and notes possible one-offs here. A lesson that comes up twice gets fixed for good. Changes land on a branch, like everything else.
- **`templates/sample-mode/`** holds the in-memory Supabase client and the data skeleton the sample-mode recipe starts from.
- **`evals/`** runs the capture on public repos it wasn't built for (Vite + Vue, a static Astro blog, a Flask app with a login), pinned to a commit: `evals/run.sh`. `evals/e2e.sh` runs the whole skill the way a new user meets it, in a headless Claude Code session with only the plugin loaded and pushing blocked, then checks the run against the rules (the plan check came first, nothing was pushed, no privacy findings are left, and every README image is committed); it has covered a Python CLI, an npm library, a Django site, an Expo app and a Chrome extension. `evals/benchmarks.sh` re-scores the benchmark repos (Excalidraw, Documenso, Uptime Kuma, create-t3-app, Novel, Screenity, Taxonomy) from their stored reviews.

## License

[MIT](LICENSE)

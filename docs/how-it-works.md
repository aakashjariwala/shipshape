# How Shipshape works

Back to the [README](../README.md).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="architecture-dark.svg">
  <img src="architecture-light.svg" alt="How the parts connect: SKILL.md, the steps Claude follows, drives check.mjs (score and secret scan), the capture config, the README on a new branch, diagram.mjs, ci.mjs and showcase.mjs. The capture config feeds capture.mjs (screenshots, Playwright and ffmpeg) and film.mjs (the demo film), which both run privacy.mjs on every page and write the frames, hero, social card and film to docs/readme/.">
</picture>

<sub>Drawn by `diagram.mjs` from [`architecture.mmd`](architecture.mmd).</sub>

- **`SKILL.md`** is the playbook: preflight, check the repo, understand the project, plan the capture and check the plan with you, capture and look at every image, write the README, fix the cheap stuff, deliver on a branch, then improve itself.
- **`check.mjs`** scores the repo in five areas, takes a separate agent's grades for the judgment calls (`--review`), compares the result with `benchmarks.json` and lists the changes worth the most points. It also scans the full git history for secrets (Anthropic, OpenAI, Stripe, AWS, GitHub, Supabase service-role keys and more), and knows which keys are meant for browser code. Read-only.
- **`capture.mjs`** starts your app on a free port with env overrides that force sample data, screenshots each page on desktop (1440 wide, 2x) and phone (3x), hides dev overlays, frames everything, records the demo at 2x with each frame's real timing, and makes the GIF and MP4.
- **`film.mjs`** makes the demo film. Claude follows [`FILM.md`](../skills/shipshape/FILM.md) to plan the shots, cut pieces of the UI out of the running app at up to 6x, and write one HTML page that draws the film at any moment `t`. The script warns about headlines over other things, empty moments, long freezes, soft pieces and a loop that jumps, then renders the frames to WebP and MP4.
- **`diagram.mjs`** draws a Mermaid diagram as two SVGs, for GitHub's light and dark themes, with rounded boxes and the app's color on the arrows, and prints the `<picture>` markup that shows the right one. **`look.mjs`** picks the app's color and the frame and diagram colors.
- **`ci.mjs`** finds the repo's install, lint, type check, test and build commands (Node with npm, pnpm, yarn or bun; Python with pip, uv or Django; Java with Maven or Gradle; at the root or in app folders like `frontend/`), runs each in a fresh clone, and writes a workflow with the ones that pass. It never overwrites an existing workflow.
- **`doctor.mjs`** checks the setup before a run (Node, Playwright, Chromium, ffmpeg, git, gh, uncommitted changes) and `--fix` installs the Playwright parts. **`trim.mjs`** runs after that install and deletes the OCR files that never load.
- **`privacy.mjs`** is the screenshot scan, and **`ocr.mjs`** reads the text inside each image for it. They, `check.mjs`, `ci.mjs`, `film.mjs`, `look.mjs` and `showcase.mjs` have tests (`npm test` in `skills/shipshape`).
- **`LESSONS.md`** is how it gets better with use. After each run, Claude fixes small, generic problems in the scripts or the playbook, and notes possible one-offs here. A lesson that comes up twice gets fixed for good. Changes land on a branch, like everything else.
- **`templates/sample-mode/`** holds the in-memory Supabase client and the data skeleton the sample-mode recipe starts from.
- **`evals/`** runs the capture on public repos it wasn't built for (Vite + Vue, a static Astro blog, a Flask app with a login), pinned to a commit: `evals/run.sh`. `evals/e2e.sh` runs the whole skill the way a new user meets it, in a headless Claude Code session with only the plugin loaded and pushing blocked, then checks the run against the rules (the plan check came first, nothing was pushed, no privacy findings are left, and every README image is committed); it has covered a Python CLI, an npm library, a Django site, an Expo app and a Chrome extension. `evals/benchmarks.sh` re-scores the benchmark repos (Excalidraw, Documenso, Uptime Kuma, create-t3-app, Novel, Screenity, Taxonomy) from their stored reviews.

## Running the scripts yourself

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

## What it has been tested on

Shipshape has run on these, start to finish:

| | Tested on |
|---|---|
| **Web apps** | Next.js (App Router, Supabase, a Turborepo monorepo), SvelteKit, Vite + Vue, Astro, React with Express + MongoDB or Firebase |
| **Server-rendered** | Flask, Django (a Wagtail CMS site), Spring Boot with JSP |
| **Mobile** | Expo with React Native Web (captured in phone frames from the web build) |
| **Browser extensions** | A Manifest V2 Chrome extension, through a preview page with a fake `chrome.*` API |
| **CLIs and libraries** | A Python CLI (its own SVG output, framed), an npm library (scored on code examples, not screenshots) |
| **Desktop and games** | Java Swing, Pygame (drawn off screen, never your desktop) |

## Installing it as a plain skill

```bash
git clone https://github.com/aakashjariwala/shipshape.git ~/Code/shipshape
ln -s ~/Code/shipshape/skills/shipshape ~/.claude/skills/shipshape
```

To set up ahead of the first run, or to see what's missing:

```bash
node skills/shipshape/scripts/doctor.mjs . --fix
```

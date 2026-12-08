<div align="center">

# Shipshape

**A Claude Code skill that makes a repo portfolio-ready.** It runs your app with sample data, captures framed screenshots, a hero image, a social preview card and a demo GIF, writes a README that shows the project off, and checks that nothing personal or secret goes public with it.

[What you get](#what-you-get) · [Install](#install) · [How it works](#how-it-works) · [Changelog](CHANGELOG.md)

<img src="docs/gallery.jpg" alt="Six repos after a Shipshape run: Listening Hub, Money Hub, Wellness Hub, Life Hub, Common Crumb and a portfolio site, each shown on desktop and phone, with repo scores going from 55–75 to 100" width="100%">

</div>

## Why

Lots of tools write a README with AI, and Claude Code can do that from one prompt. The part that takes real time is the visuals: getting the app running without your real data, taking clean screenshots on desktop and phone, recording a short demo, and making sure the repo is safe to make public. Shipshape does that part.

I built it for my own repos, where all my best work was private and half of it had no README. The gallery above is the first batch, done over two evenings, every PR reviewed and merged.

| Repo | Before | After |
|---|---|---|
| Listening Hub (Spotify stats) | 19-line text README · score 57 | screenshots, demo GIF, diagram · **100** |
| Money Hub (personal finance) | no README · score 55 | sample mode with a year of made-up money · **100** |
| Wellness Hub (health and workouts) | 29-line text README · score 70 | sample mode, real health export untracked · **100** |
| Life Hub (to-dos from Obsidian) | no README · score 55 | sample mode with made-up tasks · **100** |
| Common Crumb (bakery pre-orders) | text-only README · score 75 | demo-data script for storefront and admin · **100** |
| Portfolio site | `create-next-app` boilerplate · score 70 | real README, Next.js security update · **100** |

## What you get

- **Real screenshots, not mockups.** Playwright drives your app on desktop and phone, then puts each shot in a browser or phone frame on a clean gradient. Plus a hero image with both.
- **A demo GIF** of the main flow, and an MP4 for LinkedIn or X.
- **A social preview card** (1280×640) for when the repo link gets shared.
- **A README** with a pitch, features next to their screenshots, a Mermaid architecture diagram, setup steps and an env var table, each claim checked against the code.
- **A repo score (0–100)** before and after: README, GitHub metadata, `.gitignore`, `.env.example`, license, and a secrets scan of the **full git history**.
- **A sample mode, if your app needs one.** Apps that read from a database can't be screenshotted honestly without showing real rows. Shipshape adds a mode that only turns on in local dev with no database keys, swaps the Supabase client for an in-memory one full of made-up data, and skips the login. It never turns on in production.
- **Refresh later.** When the app changes, ask Claude Code to refresh the screenshots. It retakes them with the same setup and leaves your README text alone.

## Safe by default

- **You see the plan first.** Before it starts your app, it tells you how it will run it, which pages it will capture, what the demo does and what it will change in the repo, and waits for your yes.
- **Never your real data.** It runs the app in sample mode, and refuses to screenshot a server it didn't start.
- **Every screenshot is scanned.** The text on each page and each demo step is checked for emails, phone numbers, card numbers and endings, street addresses, ID numbers, API tokens and health terms (medications, substances, diagnoses). Anything it finds has to be fixed before the images are used. Fictional values (`example.com`, `555` numbers) pass.
- **You stay in charge of GitHub.** It works on a new branch, never pushes to your default branch, never changes visibility, and asks before pushing or opening a PR.
- **Secrets stay hidden.** The history scan shows previews only, never full keys.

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

Needs Node 20+, git, and `ffmpeg` for the GIF (`brew install ffmpeg`). The GitHub CLI (`gh`, signed in) is optional: without it the score skips the GitHub settings.

The first run installs Playwright and headless Chromium (about 210 MB) into the skill folder. To set up ahead of time, or to see what's missing:

```bash
node skills/shipshape/scripts/doctor.mjs . --fix
```

## Use

In any repo, ask Claude Code: `/shipshape`, or "make this repo portfolio-ready". Later: "refresh the README screenshots".

The scripts also work on their own:

```bash
node skills/shipshape/scripts/check.mjs path/to/repo                    # score + secrets scan, JSON
node skills/shipshape/scripts/capture.mjs .shipshape/capture.json       # screenshots, GIF, privacy scan
node skills/shipshape/scripts/capture.mjs .shipshape/capture.json --only=home --no-demo   # retake one page
```

## How it works

```mermaid
flowchart LR
  skill["SKILL.md<br/>(the steps Claude follows)"] --> check["check.mjs<br/>score + history scan"]
  skill --> cfg[".shipshape/capture.json<br/>pages, demo flow, env"]
  cfg --> capture["capture.mjs<br/>Playwright + ffmpeg"]
  capture --> privacy["privacy.mjs<br/>scan every page"]
  capture --> out["docs/readme/<br/>frames, hero, GIF, social card"]
  skill --> readme["README.md<br/>on a new branch"]
```

- **`SKILL.md`** is the playbook: preflight, check the repo, understand the project, plan the capture and check the plan with you, capture and look at every image, write the README, fix the cheap stuff, deliver on a branch, then improve itself.
- **`check.mjs`** scores the repo and scans the full git history for secrets (Anthropic, OpenAI, Stripe, AWS, GitHub, Supabase service-role keys and more). Read-only.
- **`capture.mjs`** starts your app on a free port with env overrides that force sample data, screenshots each page on desktop (1440 wide, 2x) and phone (3x), hides dev overlays, frames everything, records the demo at 2x with each frame's real timing, and makes the GIF and MP4.
- **`doctor.mjs`** checks the setup before a run (Node, Playwright, Chromium, ffmpeg, git, gh, uncommitted changes) and `--fix` installs the Playwright parts.
- **`privacy.mjs`** is the screenshot scan. It and `check.mjs` have tests (`npm test` in `skills/shipshape`).
- **`LESSONS.md`** is how it gets better with use. After each run, Claude fixes small, generic problems in the scripts or the playbook, and notes possible one-offs here. A lesson that comes up twice gets fixed for good. Changes land on a branch, like everything else.
- **`templates/sample-mode/`** holds the in-memory Supabase client and the data skeleton the sample-mode recipe starts from.
- **`evals/`** runs the capture on public repos it wasn't built for (Vite + Vue, a static Astro blog, a Flask app with a login), pinned to a commit: `evals/run.sh`.

Built on Next.js apps (App Router, Supabase, Vercel or Cloudflare) and tested on Vite, Astro and Flask. CLIs and libraries get a README with real usage output instead of screenshots.

## License

[MIT](LICENSE)

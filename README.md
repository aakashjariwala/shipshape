<div align="center">

# Shipshape

**A Claude Code plugin that gets a repo ready to show people.** It runs your app with made-up data, takes the screenshots, makes a short demo video, and writes the README.

[![Test](https://github.com/aakashjariwala/shipshape/actions/workflows/test.yml/badge.svg)](https://github.com/aakashjariwala/shipshape/actions/workflows/test.yml)

</div>

## Install

```
/plugin marketplace add aakashjariwala/shipshape
/plugin install shipshape@shipshape
```

Then run `/shipshape` in any repo.

<picture>
  <source type="image/avif" srcset="docs/demo.avif">
  <img src="docs/demo.webp" alt="Six plain repos on a dark wall, scoring 19 to 46. The camera lands on a bakery's repo and /shipshape runs. Its text-only README opens, and a hero image, screenshots, phone shots and a diagram drop into place while its score climbs from 46 to 80. The camera pulls back as the other five repos turn over to show their new images, with scores of 75 to 85." width="100%">
</picture>

<sub>Six of my repos, with their scores before and after the new README. The apps run on made-up data, and the bakery's READMEs are shortened to fit.</sub>

## Why

Claude can already write a decent README from one prompt. The slow part is getting the app running without your real data, taking good screenshots, and recording a demo. I built Shipshape to do that part for my own repos.

## What you get

- **Screenshots** on desktop and phone, close-ups of the main features, a hero image, and a social preview card
- **A short demo video** made from your app's real UI, for the README and for posting
- **A README** with a pitch, features, an architecture diagram, and setup steps, all checked against the code
- **A score out of 100** for how well the repo is presented, before and after, with the three changes that would help most
- **If you want them:** a CI workflow that runs your own checks, and a case study for your portfolio site

When the app changes, ask Claude to "refresh the README screenshots."

## Safe by default

- **You approve the plan first**, before it starts your app or changes your code.
- **It never uses your real data.** If your app has no demo mode, it offers to add one that only works in local development.
- **It checks every screenshot** for emails, phone numbers, card numbers, addresses, API keys, and health terms. It can miss small text and can't recognize a face, so look at the images yourself before you publish.
- **It checks the full git history** for leaked secrets.
- **It works on a new branch** and asks before it pushes or opens a pull request.

## Before and after

<img src="docs/gallery.jpg" alt="Listening Hub's README before a Shipshape run (setup steps only, repo score 35) next to after (title, pitch, badges and a desktop and phone screenshot, score 86), with five more of my repos below, each going from 19–46 to 83–91" width="100%">

<sub>The first README took these six repos to 75–85. Adding CI and a second run did the rest. A separate Claude agent graded the final scores using Shipshape's own guide, so they're useful for comparing repos but aren't an outside opinion.</sub>

## What you need

- Node 20+, git, and `ffmpeg` for the video. The GitHub CLI is optional.
- macOS or Linux. Windows is untested.
- An app that runs locally. It has worked with Next.js, SvelteKit, Vue, Astro, Flask, Django, Spring Boot, Expo, browser extensions, CLIs, libraries, and desktop apps.
- About 250 MB of disk space for what the first run installs (41 MB of packages, the rest is headless Chromium), and about 20 minutes for a full run.

Stuck? [Open an issue](https://github.com/aakashjariwala/shipshape/issues/new?template=stuck.yml) with what it said.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/architecture-dark.svg">
  <img src="docs/architecture-light.svg" alt="How the parts connect: SKILL.md, the steps Claude follows, drives check.mjs (score and secret scan), the capture config, the README on a new branch, diagram.mjs, ci.mjs and showcase.mjs. The capture config feeds capture.mjs (screenshots, Playwright and ffmpeg) and film.mjs (the demo film), which both run privacy.mjs on every page and write the frames, hero, social card and film to docs/readme/.">
</picture>

Claude follows the steps in [`SKILL.md`](skills/shipshape/SKILL.md), and scripts do the capturing, scanning, and scoring. [How it works](docs/how-it-works.md) covers each script, how to run them yourself, and everything it's been tested on. The [changelog](CHANGELOG.md) has what's new.

## License

[MIT](LICENSE)

# Shipshape

**A Claude Code skill that makes a repo portfolio-ready.** It runs your app with sample data, captures framed screenshots, a hero image, a social preview card and a demo GIF, writes a README that shows the project off, and checks the repo for secrets before you make it public. Everything lands on a new branch for you to review.

> Early v0.1. Built and tested on Next.js apps. Before/after gallery coming.

## What you get

- **Real screenshots, not mockups.** Playwright drives your app (desktop and phone, dark mode), then puts each shot in a browser or phone frame on a clean gradient.
- **A demo GIF** of the main flow, plus an MP4 for LinkedIn or X.
- **A social preview card** (1280×640) for when the repo link is shared.
- **A README** with a pitch, features with screenshots, a Mermaid architecture diagram, setup steps and an env var table, all checked against the code.
- **A repo score (0–100)** before and after: README, GitHub metadata, `.gitignore`, `.env.example`, license, and a secrets scan of the **full git history**.

## Safe by default

- Runs your app in sample-data mode and refuses to screenshot a server it didn't start.
- Never pushes to your default branch, changes visibility or edits GitHub settings. It suggests the `gh` commands instead.
- Shows only secret previews, never full keys.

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

Needs Node 20+, and `ffmpeg` for the GIF (`brew install ffmpeg`). Playwright installs on first run.

## Use

In any repo, ask Claude Code: `/shipshape` (or "make this repo portfolio-ready").

The scripts also work on their own:

```bash
node skills/shipshape/scripts/check.mjs path/to/repo        # score + secrets scan, JSON
node skills/shipshape/scripts/capture.mjs .shipshape/capture.json   # screenshots + GIF
```

## License

MIT

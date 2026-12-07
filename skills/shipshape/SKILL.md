---
name: shipshape
description: Make a repo portfolio-ready. Runs the app with sample data, captures framed screenshots, a hero image, a social preview card and a demo GIF, writes a polished README, scores the repo (metadata, hygiene, secrets in git history) and delivers it all on a new branch. Use when the user asks to write or improve a README, make a repo look professional, add screenshots or a demo GIF to a repo, get a repo ready to go public, or runs /shipshape.
---

# Shipshape

Turn the current repo into something worth showing: real visuals, a README that sells it, and a clean bill of health. Work in the repo the user is in (or the path they name).

Scripts live in this skill's folder (the base directory shown when this skill loads). Below, `$SKILL` means that folder.

## Rules (never break these)

- **Never capture real personal data.** Run the app in its sample / demo / local mode. If you can't find one and the app shows personal data (health, money, messages, emails, addresses), stop and ask the user how to get demo data. Don't guess.
- **Never screenshot a server you didn't start.** `capture.mjs` refuses a port that's already in use. Don't work around that.
- **Never push to the default branch, change repo visibility or edit GitHub settings** (description, topics, homepage, social image). Do the work on a new branch, then *suggest* those settings with the exact `gh` commands and let the user say yes.
- **Never print a full secret.** The check script shows previews only. Keep it that way.
- Ask before pushing the branch or opening a PR.

## Steps

### 0. Setup (first run only)
If `$SKILL/node_modules` is missing: `npm install --prefix "$SKILL"` then `npx --prefix "$SKILL" playwright install chromium`. GIFs need `ffmpeg`. If `which ffmpeg` finds nothing, tell the user how to get it (`brew install ffmpeg` on macOS) and carry on without the GIF.

### 1. Check the repo
Run `node "$SKILL/scripts/check.mjs" .` and keep the JSON. This is the **before** score. If `safeToPublish` is false, or `secrets` lists anything with severity `high`, put that first in your report.

### 2. Understand the project
Read the existing README, `package.json` (or the equivalent), the main entry points and routes, `.env.example`, `AGENTS.md` / `CLAUDE.md`, and `git log --oneline | head -40`. Work out:
- the one-line pitch (what it is and who it's for, in plain words, no hype)
- the 3–6 features worth showing, and which page shows each one
- the stack and how the parts connect (for the architecture diagram)
- how to run it locally, and **how to run it with sample data** (look for no-keys fallbacks, seed scripts, `data/*.json`, a demo mode, MSW mocks)
- the live URL if there is one (`gh repo view --json homepageUrl`, Vercel/Netlify config, README links)

Ask the user at most 2 short questions, and only if you can't infer the answer. Usually: who's the audience (employers looking at a portfolio, or developers who'll use it), and is there a live URL.

### 3. Plan the capture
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
  "flow": [
    { "goto": "/" }, { "wait": 1200 },
    { "scroll": 900, "duration": 1600 }, { "wait": 800 },
    { "click": "text=History", "after": 1200 }
  ],
  "social": { "title": "Project Name", "tagline": "One-line pitch.", "tags": ["Next.js", "Supabase"] },
  "theme": { "background": "<optional CSS background>" }
}
```

- Use `http://localhost:<port>` for `baseUrl`, not `127.0.0.1`: Next.js dev blocks its own scripts for other origins, so the page never hydrates (numbers stuck at 0, empty charts).
- `start.env` forces sample mode. Variables set here win over `.env.local` in Next.js and Vite, so set the keys the app checks to `""` to turn its database off. Use an unusual free port.
- If there's no way to run it locally but there is a public live URL showing only demo or non-personal data, leave out `start` and set `baseUrl` to the live URL.
- `hide`: CSS selectors to hide in every capture, e.g. a "sample data" banner or cookie notice. Dev overlays (Next.js, Vite) are always hidden. If you hide a sample-data banner, say in the README that screenshots use sample data.
- Pages: 2–5, each showing one feature. Per-page options: `waitFor` (selector), `before` (steps like the flow's, e.g. open a tab), `settleMs`, `fullPage`, `mobile: false`, `desktop: false`.
- Flow steps (also usable in a page's `before`): `goto`, `wait`, `click`, `hover`, `type: [selector, text]`, `press`, `scroll` (+`duration`), `scrollTo` (+`offset`: px of space left above the element, default 80), and `{ "if": selector, "then": [steps] }` to run steps only when something is showing (e.g. log in to a local admin with a test password from the env you set, only when the login form is there); any step can add `after` (ms). Aim for 8–15 seconds showing the main thing the app does. No login screens, no long waits.
- Theme: the default is a dark violet/teal gradient. If the app has a strong brand color, pick a background that fits it.

### 4. Capture
Run `node "$SKILL/scripts/capture.mjs" .shipshape/capture.json`. Then **look at every image it lists** (Read the PNGs). Check for: error pages, loading spinners, empty states, cookie banners, dev overlays (the Next.js "N" badge or error toast), and any personal data. Fix the config (selectors, waits, `before` steps, env) and run again until every image is good. Delete images you won't use.

Optional knobs: `gifWidth` (default 800), `gifFps` (default 10), `desktopViewport`, `demoViewport`. Keep `demo.gif` under ~5 MB: shorter flow, fewer long scrolls.

Outputs: `docs/readme/<page>.png` (browser frame), `<page>-mobile.png` (phone frame), `hero.png`, `social-preview.jpg` (1280×640, for GitHub's social preview), `demo.gif`. Also `.shipshape/demo.mp4` (for LinkedIn/X posts, not committed).

### 5. Write the README
Follow `$SKILL/templates/README.template.md`. Rules:
- Lead with what it does for someone. The stack comes later.
- Plain, specific sentences. No "blazing fast", "seamless", "revolutionary", "powerful", no emoji walls, no badge spam (3–5 useful badges at most).
- Every feature claim has to be true in the code. Don't invent features, numbers or users.
- Keep anything that's true and useful from the old README (setup steps, env notes, gotchas). Put it under **Run it locally** / **How it works**.
- Architecture: one small Mermaid diagram (`flowchart LR`) of the real parts. Skip it for tiny projects.
- Env vars: a table built from `.env.example`. Names and what they're for, never values.
- Images: relative paths (`docs/readme/hero.png`), alt text that says what's shown, `width` on the phone shots so they sit side by side.

### 6. Fix the cheap stuff
On the same branch, fix what's safe and obviously right: add `.shipshape/` and missing `.env*` lines to `.gitignore`, create `.env.example` from the env vars the code reads (names and comments only). **Ask** before adding a LICENSE (suggest MIT for portfolio projects) and before touching anything else.

### 7. Deliver
1. `git switch -c shipshape/readme` (or another free name). Commit the README, `docs/readme/` images and the hygiene fixes. Follow the repo's commit conventions.
2. Run `check.mjs` again for the **after** score.
3. Report to the user, short:
   - score before → after, and what's still failing
   - secrets or personal data found (file, commit, what to do: rotate the key first, then clean history with `git filter-repo` only if the repo is going public)
   - the GitHub settings to apply, as ready-to-run commands, e.g.
     `gh repo edit --description "…" --homepage "https://…" --add-topic nextjs --add-topic supabase`
     and that the social preview image has to be uploaded by hand (Settings → General → Social preview → `docs/readme/social-preview.jpg`). GitHub only shows that setting on public repos; for a private repo, say it's for when they go public (the check lists it under `later`)
   - where the demo MP4 is, for posting
4. Ask whether to push the branch and open a draft PR. On a yes: `git push -u origin HEAD` then `gh pr create --draft --fill`, using a PR body that shows the hero image and the before/after score.

## Non-web projects
- **CLI / terminal tools:** skip `capture.mjs`. If `vhs` is installed, write a `.tape` file and record a terminal GIF. Otherwise, use a short "Usage" section with real command output that you ran.
- **Libraries:** no screenshots. Lead with a 5–10 line usage example that actually runs, then the API.
- **Mobile / native apps:** ask the user for screenshots, or use the iOS Simulator if available. Frame them by pointing `pages` at nothing and dropping the images into `.shipshape/raw/<name>-mobile.png`, then run capture with `"keepRaw": true`, `"pages": [{"name": "<name>", "desktop": false}]` and no `start`.

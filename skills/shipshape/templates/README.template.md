<!--
Shipshape README template. Drop sections that don't apply. Keep it skimmable:
someone should understand what this is and see it working within 10 seconds.
-->

<div align="center">

# Project Name

**One sentence: what it does, for whom.**

[Live demo](https://…) · [How it works](#how-it-works) · [Run it locally](#run-it-locally)

<!-- 3–5 badges max, only ones that carry information -->
![Next.js](https://img.shields.io/badge/Next.js-000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)

<img src="docs/readme/hero.png" alt="Project Name on desktop and phone" width="100%">

</div>

## Why

Two or three sentences. The problem, and what this does about it. Personal is fine ("I wanted…"); just keep it short.

## Features

<!-- 3–6 features. Each: bold name, one sentence of what it does for the user. The 2–4 that make this app
     different get a labeled close-up (feature-*.png). -->

**Feature one.** What it lets you do, in one sentence.

<img src="docs/readme/feature-name.png" alt="What this close-up shows, including what its labels say" width="100%">

**Feature two.** What it lets you do.

<p align="center">
  <img src="docs/readme/home-mobile.png" alt="Home on a phone" width="260">
  <img src="docs/readme/other-mobile.png" alt="Other page on a phone" width="260">
</p>

## Demo

<!-- demo.avif and demo.webp from film.mjs (both: Safari plays the WebP slowly), or one <img> with demo.gif from a plain recording. The alt text says what happens, shot by shot. -->
<picture>
  <source type="image/avif" srcset="docs/readme/demo.avif">
  <img src="docs/readme/demo.webp" alt="A post is typed and lands in the feed, a Spanish post is translated, and its author gets a follower" width="100%">
</picture>

## How it works

<!-- One small diagram of the real parts, then 3–6 bullets on the interesting bits.
     Source in docs/readme/architecture.mmd, e.g.
       flowchart LR
         A[Browser] --> B[Next.js app on Vercel]
         B --> C[(Supabase Postgres)]
         D[Cron every 15 min] --> B
         B --> E[External API]
     drawn with scripts/diagram.mjs, which prints this markup: -->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/architecture-dark.svg">
  <img src="docs/readme/architecture-light.svg" alt="How the parts connect: the browser talks to the Next.js app on Vercel, which reads Supabase Postgres and an external API; a cron job calls the app every 15 minutes">
</picture>

- **The interesting part:** how a tricky thing is solved, in one or two sentences.
- Where data comes from and how often it updates.

**Stack:** Next.js · TypeScript · Tailwind · Supabase · Vercel

## Run it locally

```bash
git clone https://github.com/OWNER/REPO.git
cd REPO
cp .env.example .env.local
npm install
npm run dev
```

Without keys in `.env.local` it runs on sample data. <!-- say this only if it's true -->

| Variable | What it's for |
|---|---|
| `EXAMPLE_KEY` | What it's for, and where to get it |

## What's next

- A short list of real next steps (optional; drop it if there's nothing planned).

## License

MIT <!-- only if a LICENSE file exists -->

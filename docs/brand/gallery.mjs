// Builds docs/gallery.jpg (the README image) and, with --social, docs/social-preview.jpg
// (1280x640, under GitHub's 1 MB limit). Reads each repo's docs/readme/hero.png from
// the folder that holds them (default ~/Code). Run: node docs/brand/gallery.mjs [--social] [--code=<folder>]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const { chromium } = await import(new URL("../../skills/shipshape/node_modules/playwright/index.mjs", import.meta.url));

const code = process.argv.find((a) => a.startsWith("--code="))?.slice(7) || path.join(os.homedir(), "Code");
const social = process.argv.includes("--social");
const out = new URL(social ? "../social-preview.jpg" : "../gallery.jpg", import.meta.url).pathname;
const png = (f) => `data:image/png;base64,${fs.readFileSync(f).toString("base64")}`;
const others = [
  ["money-hub", "Money Hub", 23, 82], ["wellness-hub", "Wellness Hub", 39, 85], ["life-hub", "Life Hub", 19, 80],
  ["microbakery", "Common Crumb", 46, 80], ["portfolio", "Portfolio", 24, 75],
];

const gh = { bg: "#0d1117", border: "#30363d", text: "#e6edf3", muted: "#8d96a0", code: "rgba(110,118,129,.4)", link: "#4493f8" };
const c = (s) => `<code style="background:${gh.code};border-radius:5px;padding:.15em .35em;font:12.5px ui-monospace,SFMono-Regular,Menlo,monospace">${s}</code>`;

// A GitHub repo page, cropped to the top of the README.
const window_ = (repo, body, height) => `
<div style="background:${gh.bg};border:1px solid ${gh.border};border-radius:14px;overflow:hidden;height:${height}px;position:relative;box-shadow:0 30px 70px rgba(0,0,0,.5)">
  <div style="display:flex;align-items:center;gap:10px;padding:14px 20px;border-bottom:1px solid ${gh.border};color:${gh.muted};font-size:15px">
    <svg width="18" height="18" viewBox="0 0 16 16" fill="${gh.muted}"><path d="M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8ZM5 12.25a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.25a.25.25 0 0 1-.4.2l-1.45-1.087a.249.249 0 0 0-.3 0L5.4 15.7a.25.25 0 0 1-.4-.2Z"/></svg>
    <span>aakashjariwala / <b style="color:${gh.text}">${repo}</b></span>
    <span style="margin-left:auto;border-bottom:2px solid #f78166;padding-bottom:2px;color:${gh.text}">README</span>
  </div>
  <div style="padding:26px 34px;color:${gh.text};font-size:15px;line-height:1.55">${body}</div>
  <div style="position:absolute;left:0;right:0;bottom:0;height:90px;background:linear-gradient(transparent,${gh.bg})"></div>
</div>`;

const h2 = (t) => `<div style="font-size:21px;font-weight:600;border-bottom:1px solid ${gh.border};padding-bottom:6px;margin:22px 0 12px">${t}</div>`;
const before = `
<div style="font-size:29px;font-weight:600;border-bottom:1px solid ${gh.border};padding-bottom:8px;margin-bottom:14px">listening hub</div>
<p style="margin:0 0 4px">My Spotify listening stats for the week, styled from the #1 song's cover.</p>
${h2("Setup")}
<ol style="margin:0;padding-left:22px">
<li>${c("cp .env.example .env.local")}. Without the Supabase keys the page shows made-up sample plays.</li>
<li>Paste ${c("supabase/music-tables.sql")} into the Supabase project's SQL Editor, then ${c("supabase/vault-setup.local.sql")} (gitignored, holds the secrets).</li>
<li>Make a Spotify developer app with the redirect URI ${c("http://127.0.0.1:3010/api/spotify/callback")}, put its ID and secret in ${c(".env.local")}.</li>
<li>${c("npm run dev")}, then open the login route once. It writes ${c("SPOTIFY_REFRESH_TOKEN")} into ${c(".env.local")}; restart the dev server.</li>
<li>${c("npm run sync")} pulls the last 50 plays. After deploying, Supabase pg_cron calls ${c("/api/sync")} every 15 minutes.</li>
</ol>
${h2("How it works")}
<ul style="margin:0;padding-left:22px">
<li>${c("app/api/sync")} gets the last 50 plays from Spotify and saves them through the ${c("music_add_plays")} database function, which checks ${c("SYNC_SECRET")}.</li>
<li>${c("lib/plays.ts")} reads the week's plays with the anon key.</li>
<li>${c("lib/week.ts")} ranks tracks and artists and builds the day x hour grid.</li>
</ul>`;

const badge = (label, color) => `<span style="display:inline-block;background:${color};color:#fff;font:600 11.5px -apple-system,sans-serif;padding:3px 8px;border-radius:4px;margin:0 3px">${label}</span>`;
const after = `
<div style="text-align:center">
  <div style="font-size:31px;font-weight:600;border-bottom:1px solid ${gh.border};padding-bottom:8px;margin-bottom:12px">Listening Hub</div>
  <p style="margin:0 auto 10px;font-weight:600;max-width:640px">My Spotify week as a record sleeve: top songs, top artists and when I listen, restyled every week from the #1 song's cover.</p>
  <p style="margin:0 0 10px;color:${gh.link}">Live site · How it works · Run it locally</p>
  <div style="margin-bottom:16px">${badge("Next.js 16", "#000")}${badge("TypeScript", "#3178C6")}${badge("Supabase", "#3FCF8E")}${badge("Spotify Web API", "#1DB954")}</div>
  <img src="${png(`${code}/listening-hub/docs/readme/hero.png`)}" style="width:100%;border-radius:8px;display:block">
</div>`;

const score = (label, n, good) => `<div style="display:flex;align-items:baseline;gap:14px;margin:0 4px 14px">
  <span style="font-size:24px;font-weight:600;color:${good ? "#e9ecf2" : "#a1a7b8"}">${label}</span>
  <span style="font-size:20px;color:#a1a7b8">repo score <b style="color:${good ? "#5bd6a0" : "#e9ecf2"};font-size:24px">${n}</b></span></div>`;

const html = `<html><body style="margin:0"><div id="stage" style="width:1800px;${social ? "height:900px;overflow:hidden;" : ""}padding:${social ? "48px 64px 0" : "60px 64px 64px"};box-sizing:border-box;font-family:-apple-system,'SF Pro Display',Inter,sans-serif;color:#e9ecf2;background:radial-gradient(1200px 650px at 8% -10%, rgba(124,92,255,.45), transparent 60%),radial-gradient(1100px 700px at 105% 105%, rgba(0,200,180,.28), transparent 60%),#09090b">
  <div style="margin:0 4px ${social ? 30 : 40}px">
    <div style="font-size:60px;font-weight:700;letter-spacing:-.025em">Shipshape</div>
    <div style="font-size:27px;color:#b4bacb;margin-top:6px">One run turns a plain README into one that shows the app. Screenshots use sample data, never real data.</div>
  </div>
  <div style="display:grid;grid-template-columns:1fr 64px 1.25fr;align-items:center">
    <div>${score("Before", 35, false)}<div style="opacity:.92">${window_("listening-hub", before, social ? 590 : 720)}</div></div>
    <div style="text-align:center;font-size:44px;color:#5bd6a0;padding-top:40px">→</div>
    <div>${score("After one Shipshape run", 83, true)}${window_("listening-hub", after, social ? 590 : 720)}</div>
  </div>
  ${social ? "" : `<div style="margin:52px 4px 18px;font-size:22px;color:#a1a7b8">Five more of my repos, same run:</div>
  <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:22px">
  ${others.map(([r, n, s, a]) => `<div><img src="${png(`${code}/${r}/docs/readme/hero.png`)}" style="width:100%;border-radius:10px;display:block;box-shadow:0 14px 34px rgba(0,0,0,.45)">
    <div style="display:flex;justify-content:space-between;margin:12px 4px 0;font-size:19px"><span style="font-weight:600">${n}</span><span style="color:#a1a7b8">${s} → <b style="color:#5bd6a0">${a}</b></span></div></div>`).join("")}
  </div>`}
</div></body></html>`;

const b = await chromium.launch();
const p = await (await b.newContext({ deviceScaleFactor: social ? 1280 / 1800 : 2, viewport: { width: 1800, height: 1400 } })).newPage();
await p.setContent(html);
await p.waitForLoadState("load");
await p.locator("#stage").screenshot({ path: out, type: "jpeg", quality: social ? 88 : 85 });
await b.close();
console.log(out);

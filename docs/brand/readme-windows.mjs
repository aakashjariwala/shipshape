// Shared by gallery.mjs and demo.mjs: Listening Hub's README before and after a Shipshape run, drawn as
// GitHub repo pages. `code` is the folder that holds the repos (for the hero image).
import fs from "node:fs";

export function readmeWindows(code) {
  const png = (f) => `data:image/png;base64,${fs.readFileSync(f).toString("base64")}`;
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

  return { window_, before, after, gh };
}

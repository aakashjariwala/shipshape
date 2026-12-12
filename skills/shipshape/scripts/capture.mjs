#!/usr/bin/env node
// Captures README visuals for a web app: raw screenshots, framed screenshots,
// a hero image, a GitHub social preview card and a demo GIF/MP4.
//
//   node capture.mjs <path/to/.shipshape/capture.json> [--only=home,stats] [--no-demo]
//
// --only     retake just these pages (others keep their last screenshots); hero and social card are
//            remade only if the hero page is in the list
// --no-demo  skip the demo GIF/MP4
// --demo-only  just remake the demo GIF/MP4 (screenshots, hero and social card stay as they are)
// --frame-only  re-frame the last raw screenshots (.shipshape/raw) without starting the app: for a new
//               look or theme. Skips the demo.
//
// Paths in the config are relative to the repo root (the folder that holds .shipshape/).

import { chromium, devices } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { scanText } from "./privacy.mjs";
import { accentFromColors, accentFromPixels, backdrop, chrome } from "./look.mjs";
import { planCamera, cameraAt, cursorAt, tapAt, captionAt, stageTransform } from "./demo.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
const only = flag("only")?.split("=")[1]?.split(",").map((s) => s.trim()).filter(Boolean) ?? null;
const noDemo = Boolean(flag("no-demo"));
const demoOnly = Boolean(flag("demo-only"));
const frameOnly = Boolean(flag("frame-only"));
const configPath = path.resolve(args.find((a) => !a.startsWith("--")) ?? ".shipshape/capture.json");
if (!fs.existsSync(configPath)) fail(`No config at ${configPath}`);
const cfg = JSON.parse(fs.readFileSync(configPath, "utf8"));
const repoRoot = path.resolve(path.dirname(configPath), "..");
const outDir = path.resolve(repoRoot, cfg.outDir ?? "docs/readme");
const workDir = path.resolve(repoRoot, ".shipshape");
const rawDir = path.join(workDir, "raw");
fs.mkdirSync(outDir, { recursive: true });
// Start each run with an empty raw/ so pages removed from the config don't get framed again.
if (!cfg.keepRaw && !only && !demoOnly && !frameOnly) fs.rmSync(rawDir, { recursive: true, force: true });
fs.mkdirSync(rawDir, { recursive: true });

const baseUrl = (cfg.baseUrl ?? `http://127.0.0.1:${cfg.start?.port ?? 3000}`).replace(/\/$/, "");
// A path is joined to baseUrl (or the page's own baseUrl, for apps on several hosts); a full URL is used as is.
const urlFor = (p, base = baseUrl) => (/^https?:\/\//.test(p) ? p : base.replace(/\/$/, "") + p);
const colorScheme = cfg.colorScheme ?? "dark";
// theme.accent: the app's main color (picked from the hero screenshot when not set). The hero and social
// card sit on a deep shade of it; theme.background overrides that with any CSS background. Inline
// screenshots have no backdrop unless theme.inlineBackdrop is true.
const theme = {
  displayUrl: cfg.displayUrl ?? new URL(baseUrl).host,
  ...cfg.theme,
};
// The window frame matches each screenshot: light chrome around a light page, dark around a dark one.
let frame = chrome(colorScheme);
let stageBg = theme.background ?? null; // set in frameImages once the accent is known
const result = { outDir: rel(outDir), files: [], warnings: [], privacy: [] };
const allPages = cfg.pages ?? [{ name: "home", path: "/" }];
const pagesToTake = only ? allPages.filter((p) => only.includes(p.name)) : allPages;
if (only && pagesToTake.length !== only.length) fail(`--only names a page that isn't in the config: ${only.filter((n) => !allPages.some((p) => p.name === n)).join(", ")}`);

// Elements hidden in every screenshot and recording: dev overlays plus anything
// listed in cfg.hide (sample-data banners, cookie notices).
const DEV_OVERLAYS = [
  "nextjs-portal", "#__next-build-watcher", "vite-error-overlay", // Next.js, Vite
  "#__vue-devtools-container__", "#vue-inspector-container", "#nuxt-devtools-container", // Vue, Nuxt
  "astro-dev-toolbar", "#svelte-inspector-host", ".tsqd-parent-container", // Astro, Svelte, TanStack Query
];
const hideCss = [...DEV_OVERLAYS, ...(cfg.hide ?? [])]
  .map((sel) => `${sel}{display:none!important}`)
  .join("\n");
async function prepareContext(ctx) {
  await ctx.addInitScript((css) => {
    const add = () => {
      const st = document.createElement("style");
      st.textContent = css;
      document.documentElement.appendChild(st);
    };
    if (document.documentElement) add();
    else document.addEventListener("DOMContentLoaded", add);
  }, hideCss);
  return ctx;
}


// ---------------------------------------------------------------- server

async function startServer(start) {
  if (!start) return null;
  const port = start.port;
  if (await portInUse(port)) {
    fail(
      `Port ${port} is already in use. Something else is running there (maybe the real app with real data). ` +
        `Pick a free port in capture.json.`,
    );
  }
  const env = { ...process.env, ...start.env, PORT: String(port), BROWSER: "none" };
  const child = spawn(start.command, {
    cwd: path.resolve(repoRoot, start.cwd ?? "."),
    env,
    shell: true,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  const logFile = path.join(workDir, "server.log");
  fs.writeFileSync(logFile, "");
  const onData = (d) => {
    log += d;
    fs.appendFileSync(logFile, d);
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("exit", (code, sig) => fs.appendFileSync(logFile, `\n[shipshape] server exited: code ${code} signal ${sig}\n`));
  const deadline = Date.now() + (start.timeoutMs ?? 120_000);
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      // Some dev servers detach and exit 0 (Astro does when it detects an AI agent). The server then
      // keeps running on the port, outside Shipshape's control, so say so instead of "exited early".
      if (child.exitCode === 0 && (await portInUse(port))) {
        fail(
          `"${start.command}" started the server in the background and exited, so Shipshape can't manage or stop it. ` +
            `It is still running on port ${port}: stop it (for Astro, \`astro dev stop\` or \`astro preview stop\`), then use a command that stays in the foreground ` +
            `(for Astro 7+, add --ignore-lock).\n${log.slice(-1000)}`,
        );
      }
      fail(`Server exited early:\n${log.slice(-2000)}`);
    }
    try {
      await fetch(baseUrl, { redirect: "manual" });
      return child;
    } catch {
      await sleep(500);
    }
  }
  stopServer(child);
  fail(`Server did not answer at ${baseUrl} in time:\n${log.slice(-2000)}`);
}

function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {}
}

// Check IPv4 and IPv6: some servers (Astro preview, Vite on newer Node) listen on ::1 only.
async function portInUse(port) {
  const tryHost = (host) =>
    new Promise((resolve) => {
      const s = net.connect({ port, host });
      s.once("connect", () => (s.destroy(), resolve(true)));
      s.once("error", () => resolve(false));
    });
  return (await tryHost("127.0.0.1")) || (await tryHost("::1"));
}

// ---------------------------------------------------------------- screenshots

async function capturePages(browser) {
  const desktop = await prepareContext(await browser.newContext({
    viewport: cfg.desktopViewport ?? { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    colorScheme,
  }));
  const mobile = await prepareContext(await browser.newContext({
    ...devices["iPhone 15 Pro"],
    // Fill the framed screen exactly: 852pt tall minus the status-bar strip.
    viewport: { width: 393, height: 797 },
    deviceScaleFactor: 3,
    colorScheme,
  }));
  for (const p of pagesToTake) {
    for (const [kind, ctx] of [
      ["desktop", desktop],
      ["mobile", mobile],
    ]) {
      if (kind === "mobile" && p.mobile === false) continue;
      if (kind === "desktop" && p.desktop === false) continue;
      const page = await ctx.newPage();
      const res = await page.goto(urlFor(p.path, p.baseUrl), { waitUntil: "networkidle", timeout: 90_000 });
      if (p.waitFor) {
        await page.waitForSelector(p.waitFor, { timeout: 30_000 }).catch((e) => {
          throw new Error(`${p.name} (${kind}, ${p.path}): waitFor "${p.waitFor}" never became visible. ` +
            `Check the selector or drop waitFor and use settleMs.\n${e.message}`);
        });
      }
      for (const step of p.before ?? []) await runStep(page, step);
      await page.waitForTimeout(p.settleMs ?? 1200);
      const file = path.join(rawDir, `${p.name}-${kind}.png`);
      // A debug page is never saved: it prints environment details (paths, usernames, emails).
      if (await checkForErrors(page, p, p.before?.length ? null : res?.status()) === "debug") {
        fs.rmSync(file, { force: true });
        await page.close();
        continue;
      }
      await scanPage(page, `${p.name} (${kind})`);
      if (kind === "desktop") uiColors.push(...(await readUiColors(page)));
      await page.screenshot({ path: file, fullPage: Boolean(p.fullPage), animations: "disabled" });
      await page.close();
    }
  }
  await desktop.close();
  await mobile.close();
}

// The colors the app's own UI uses, for picking its accent: button backgrounds, nav bars, link text.
const uiColorsFile = path.join(rawDir, "ui-colors.json");
const uiColors = fs.existsSync(uiColorsFile) && (only || frameOnly) ? JSON.parse(fs.readFileSync(uiColorsFile, "utf8")) : [];
async function readUiColors(page) {
  return page.evaluate(() => {
    const out = [];
    const seen = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const take = (sel, prop, w) => {
      for (const el of document.querySelectorAll(sel)) if (seen(el)) out.push([getComputedStyle(el)[prop], w]);
    };
    take('button, [role="button"], .btn, input[type="submit"], [class*="button"]', "backgroundColor", 4);
    take('nav, header, [class*="navbar"], [class*="sidebar"]', "backgroundColor", 3);
    take('a, nav a, h1, h2, [class*="badge"]', "color", 1);
    take('button, .btn, [class*="button"]', "borderTopColor", 1);
    return out.slice(0, 4000);
  }).catch(() => []);
}

async function checkForErrors(page, p, status) {
  const text = (await page.innerText("body").catch(() => "")) ?? "";
  if (status >= 400) result.warnings.push(`${p.name} (${p.path}) returned HTTP ${status}. Check the screenshot.`);
  // Framework debug pages (Django, Werkzeug/Flask, Rails, Laravel) also print environment details,
  // which can leak the machine's paths, usernames and emails into the image.
  const debug = [
    /Exception Value:[\s\S]*Traceback/,
    /Traceback \(most recent call last\)/,
    /Action Controller: Exception caught/,
    /Whoops[,!] .*went wrong/i,
  ].find((r) => r.test(text));
  if (debug) {
    result.warnings.push(`${p.name} (${p.path}) is a framework debug/error page, not the app, so it wasn't saved (debug pages print environment details). Fix the error and run again.`);
    return "debug";
  }
  const bad = [
    "Application error",
    "Unhandled Runtime Error",
    "This page could not be found",
    "Internal Server Error",
    "Something went wrong",
  ].find((s) => text.includes(s));
  if (bad) result.warnings.push(`${p.name} (${p.path}) shows "${bad}". Check the screenshot.`);
}

/** Personal data in what the page shows (see privacy.mjs). cfg.privacy.allow lists text that's fine to show. */
async function scanPage(page, where) {
  const text = (await page.innerText("body").catch(() => "")) ?? "";
  for (const f of scanText(text, cfg.privacy?.allow ?? [])) {
    if (!result.privacy.some((x) => x.kind === f.kind && x.match === f.match)) result.privacy.push({ where, ...f });
  }
}

// ---------------------------------------------------------------- framing

async function frameImages(browser) {
  const ctx = await browser.newContext({ deviceScaleFactor: 2, viewport: { width: 1400, height: 1000 } });
  const page = await ctx.newPage();
  const pages = allPages;

  // The app's accent: from the config, else from the hero's desktop screenshot.
  const hero = heroPlan(pages);
  const heroRaw = hero?.desktop ?? hero?.phones?.[0] ?? path.join(rawDir, `${pages[0].name}-desktop.png`);
  let accent = theme.accent ?? null;
  if (uiColors.length) fs.writeFileSync(uiColorsFile, JSON.stringify(uiColors));
  if (!accent) accent = accentFromColors(uiColors);
  if (!accent && fs.existsSync(heroRaw)) accent = await sampleAccent(page, heroRaw);
  result.accent = accent;
  if (!stageBg) stageBg = backdrop(accent).css;
  // diagram.mjs draws architecture diagrams in the same color.
  fs.writeFileSync(path.join(workDir, "look.json"), JSON.stringify({ accent, colorScheme }, null, 2) + "\n");

  for (const p of pagesToTake) {
    const d = path.join(rawDir, `${p.name}-desktop.png`);
    const m = path.join(rawDir, `${p.name}-mobile.png`);
    if (fs.existsSync(d)) frame = chrome((await brightness(page, d)) > 0.55 ? "light" : "dark");
    if (fs.existsSync(d)) await renderTo(page, browserFrameHtml(d, p.path, p.displayUrl), path.join(outDir, `${p.name}.png`), { omitBackground: plainInline });
    if (fs.existsSync(m)) await renderTo(page, phoneFrameHtml(m), path.join(outDir, `${p.name}-mobile.png`), { omitBackground: plainInline });
  }

  // hero: false skips the hero and social card (e.g. a second config for the same repo).
  if (!hero) return ctx.close();
  if (only && !hero.names.some((n) => only.includes(n))) return ctx.close();
  const socialFile = path.join(outDir, "social-preview.jpg");
  const social = cfg.social !== false && (await browser.newContext({ deviceScaleFactor: 1, viewport: { width: 1280, height: 640 } }));
  const sp = social && (await social.newPage());
  if (hero.phones) {
    // Phone-first apps: a row of framed phones instead of a browser window with empty sides.
    await renderTo(page, phoneRowHtml(hero.phones), path.join(outDir, "hero.png"));
    if (sp) await renderTo(sp, socialHtml({ phones: hero.phones.slice(0, 2) }), socialFile, { type: "jpeg", quality: 88 });
  } else {
    frame = chrome((await brightness(page, hero.desktop)) > 0.55 ? "light" : "dark");
    await renderTo(page, heroHtml(hero.desktop, hero.mobile, hero.displayUrl), path.join(outDir, "hero.png"));
    if (sp) await renderTo(sp, socialHtml({ desktop: hero.desktop }), socialFile, { type: "jpeg", quality: 88 });
  }
  if (social) await social.close();
  await ctx.close();
}

/**
 * What the hero and social card show. `hero` in the config: a page name (default: the first page),
 * false for none, or { "phones": ["page", …] } for a row of 1–3 phone shots. A hero page with no desktop
 * shot (a phone-only app, `desktop: false`) gets the phone row on its own, from the first pages with one.
 */
function heroPlan(pages) {
  if (cfg.hero === false) return null;
  const raw = (name, kind) => {
    const f = path.join(rawDir, `${name}-${kind}.png`);
    return fs.existsSync(f) ? f : null;
  };
  const phoneRow = (names) => {
    const phones = names.map((n) => raw(n, "mobile")).filter(Boolean).slice(0, 3);
    return phones.length ? { names, phones } : null;
  };
  if (cfg.hero && typeof cfg.hero === "object") {
    if (!Array.isArray(cfg.hero.phones) || !cfg.hero.phones.length) fail(`"hero" must be a page name, false, or { "phones": ["page", …] }.`);
    return phoneRow(cfg.hero.phones);
  }
  const name = cfg.hero ?? pages[0].name;
  const desktop = pages.find((p) => p.name === name)?.desktop !== false && raw(name, "desktop");
  if (desktop) return { names: [name], desktop, mobile: raw(name, "mobile"), displayUrl: pages.find((p) => p.name === name)?.displayUrl };
  const withPhones = [name, ...pages.map((p) => p.name).filter((n) => n !== name)].filter((n) => raw(n, "mobile"));
  return phoneRow(withPhones.slice(0, 3));
}

// Mean brightness (0–1) of the top quarter of a screenshot, where the app's chrome and page background are.
async function brightness(page, file) {
  await page.setContent(`<img id="s" src="${dataUri(file)}">`, { waitUntil: "load" });
  return page.evaluate(() => {
    const img = document.getElementById("s");
    const w = 160, h = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * 160));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, Math.max(1, Math.round(h / 4))).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    return sum / (d.length / 4);
  });
}

async function sampleAccent(page, file) {
  await page.setContent(`<img id="s" src="${dataUri(file)}">`, { waitUntil: "load" });
  const pixels = await page.evaluate(() => {
    const img = document.getElementById("s");
    const w = 240, h = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * 240));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0, w, h);
    return Array.from(g.getImageData(0, 0, w, h).data);
  });
  return accentFromPixels(pixels);
}

async function renderTo(page, html, file, opts = {}) {
  await page.setContent(html, { waitUntil: "load" });
  // Color each status-bar strip like the top row of its screenshot.
  await page.evaluate(() => {
    for (const screen of document.querySelectorAll(".screen")) {
      const img = screen.querySelector("img");
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = 4;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const [r, g, b] = ctx.getImageData(2, 1, 1, 1).data;
      screen.style.background = `rgb(${r},${g},${b})`;
    }
  });
  const buf = await page.locator("#stage").screenshot({ path: file, ...opts });
  // Transparent shots must stay transparent outside the rounded frame: an opaque corner shows as a
  // white (or colored) notch on GitHub's other theme. Read the four corners back and stop if any is solid.
  if (opts.omitBackground) {
    const alphas = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const w = c.width - 1, h = c.height - 1;
      return [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3]);
    }, `data:image/png;base64,${buf.toString("base64")}`);
    if (alphas.some((a) => a !== 0)) fail(`${rel(file)}: the corners should be transparent but have alpha ${alphas.join(", ")}.`);
  }
  result.files.push(rel(file));
}

const dataUri = (file) => `data:image/png;base64,${fs.readFileSync(file).toString("base64")}`;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// The stage is the backdrop. Hero and social card: the app-colored backdrop with a shadow under the
// window. Inline shots ("plain"): transparent, a thin border instead of a shadow, so they sit cleanly
// on GitHub in light and dark mode.
const baseCss = (plain = false) => `
  *{box-sizing:border-box;margin:0}
  body{background:transparent;font-family:-apple-system,BlinkMacSystemFont,"Inter","Segoe UI",sans-serif}
  #stage{display:inline-block;background:${plain ? "transparent" : stageBg};padding:${plain ? "1px" : "56px"}}
  .win{border-radius:${plain ? 10 : 14}px;overflow:hidden;background:${frame.win};
       box-shadow:0 0 0 1px ${frame.line}${plain ? "" : ",0 30px 80px rgba(0,0,0,.55)"}}
  .bar{height:40px;display:flex;align-items:center;gap:8px;padding:0 14px;background:${frame.bar};
       border-bottom:1px solid ${frame.line}}
  .dot{width:12px;height:12px;border-radius:50%}
  .url{margin-left:18px;flex:1;max-width:420px;height:24px;border-radius:7px;background:${frame.url};
       color:${frame.urlText};font-size:12px;display:flex;align-items:center;padding:0 12px}
  .win img{display:block}
  .phone{border-radius:54px;padding:12px;background:#0b0b0d;
         box-shadow:0 0 0 2px #2b2b30${plain ? "" : ",0 30px 80px rgba(0,0,0,.6)"};position:relative}
  .screen{border-radius:42px;overflow:hidden;background:#000;display:flex;flex-direction:column}
  .screen .sb{flex:none}
  .screen img{display:block}
  .island{position:absolute;top:24px;left:50%;transform:translateX(-50%);width:110px;height:32px;
          border-radius:20px;background:#000}
`;

const plainInline = !theme.inlineBackdrop;

function browserFrameHtml(file, urlPath, displayUrl = theme.displayUrl, width = 1100) {
  return `<style>${baseCss(plainInline)}</style><div id="stage">
    <div class="win" style="width:${width}px">
      <div class="bar"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span>
        <span class="dot" style="background:#28c840"></span><span class="url">${esc(displayUrl)}${esc(urlPath === "/" || /^https?:/.test(urlPath) ? "" : urlPath)}</span></div>
      <img src="${dataUri(file)}" style="width:${width}px">
    </div></div>`;
}

// A phone screen: a status-bar strip (colored like the top of the page) above the
// screenshot, cropped to an iPhone's 19.5:9 shape.
function phoneScreen(file, width) {
  const h = Math.round(width * (852 / 393));
  const sb = Math.round(width * 0.14);
  return `<div class="screen" style="width:${width}px;height:${h}px"><div class="sb" style="height:${sb}px"></div>
    <img src="${dataUri(file)}" style="width:${width}px"></div>`;
}

function phoneFrameHtml(file, width = 300) {
  return `<style>${baseCss(plainInline)}</style><div id="stage" style="padding:${plainInline ? "2px" : "56px 80px"}">
    <div class="phone" style="width:${width + 24}px"><div class="island"></div>${phoneScreen(file, width)}</div></div>`;
}

function heroHtml(desktop, mobile, displayUrl = theme.displayUrl) {
  const phone = mobile
    ? `<div class="phone" style="width:254px;position:absolute;right:40px;bottom:40px"><div class="island" style="width:90px;height:26px;top:22px"></div>
         ${phoneScreen(mobile, 230)}</div>`
    : "";
  return `<style>${baseCss()}</style><div id="stage" style="position:relative;padding:56px ${mobile ? 150 : 56}px 56px 56px">
    <div class="win" style="width:1100px">
      <div class="bar"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span>
        <span class="dot" style="background:#28c840"></span><span class="url">${esc(displayUrl)}</span></div>
      <img src="${dataUri(desktop)}" style="width:1100px"></div>${phone}</div>`;
}

// A row of framed phones: the middle one (or the first, for two) a little bigger and higher.
function phoneRowHtml(files) {
  const mid = files.length === 3 ? 1 : 0;
  const phones = files.map((f, i) => {
    const w = i === mid ? 330 : 290;
    return `<div class="phone" style="width:${w + 24}px;${i === mid ? "" : "margin-top:70px"}"><div class="island"></div>${phoneScreen(f, w)}</div>`;
  });
  return `<style>${baseCss()}</style><div id="stage" style="padding:64px 120px 72px">
    <div style="display:flex;gap:64px;align-items:flex-start">${phones.join("")}</div></div>`;
}

function socialHtml({ desktop, phones }) {
  const s = cfg.social ?? {};
  return `<style>${baseCss()}
    #stage{width:1280px;height:640px;padding:0;position:relative;overflow:hidden}
    .txt{position:absolute;left:72px;top:0;bottom:0;width:470px;display:flex;flex-direction:column;justify-content:center;color:#fafafa}
    h1{font-size:64px;line-height:1.02;letter-spacing:-.03em;font-weight:750}
    p{margin-top:20px;font-size:26px;line-height:1.35;color:#a1a1aa}
    .tags{margin-top:28px;display:flex;flex-wrap:wrap;gap:8px}
    .tag{font-size:16px;color:#d4d4d8;border:1px solid rgba(255,255,255,.14);border-radius:999px;padding:6px 12px}
    .shot{position:absolute;left:600px;top:90px;width:900px}
  </style><div id="stage">
    <div class="txt"><h1>${esc(s.title ?? cfg.name ?? "")}</h1><p>${esc(s.tagline ?? "")}</p>
      <div class="tags">${(s.tags ?? []).map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div></div>
    ${phones
      ? phones.map((f, i) => `<div class="phone" style="width:${280 + 24}px;position:absolute;left:${640 + i * 330}px;top:${70 + i * 44}px">
          <div class="island"></div>${phoneScreen(f, 280)}</div>`).join("")
      : `<div class="win shot"><div class="bar"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span>
      <span class="dot" style="background:#28c840"></span></div><img src="${dataUri(desktop)}" style="width:900px"></div>`}
  </div>`;
}

// ---------------------------------------------------------------- demo recording

async function recordDemo(browser) {
  // Records with Chrome's screencast at 2x instead of Playwright's recordVideo, which is a low-bitrate
  // 1x VP8 stream: text came out smeared and motion stuttered. Each frame is saved as it's painted,
  // with its time, so the GIF plays at the real speed.
  const size = cfg.demoViewport ?? { width: 1280, height: 800 };
  const scale = cfg.demoScale ?? 2;
  const framesDir = path.join(workDir, "frames");
  fs.rmSync(framesDir, { recursive: true, force: true });
  fs.mkdirSync(framesDir, { recursive: true });
  // reducedMotion: the app's own prefers-reduced-motion styles stop ambient animation (drifting glows,
  // shimmer), which otherwise changes every pixel of every frame and balloons the GIF.
  const reducedMotion = cfg.reducedMotion ? "reduce" : "no-preference";
  const ctx = await prepareContext(await browser.newContext({ viewport: size, deviceScaleFactor: scale, colorScheme, reducedMotion }));
  // Load every page the flow visits once, unrecorded: dev servers (Next.js, Vite) compile a route on its
  // first visit, and a recording made during that shows stale or half-loaded screens.
  const warm = await ctx.newPage();
  for (const step of cfg.flow) if (step.goto) await warm.goto(urlFor(step.goto), { waitUntil: "networkidle", timeout: 90_000 }).catch(() => {});
  await warm.close();
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  const now = () => performance.now() / 1000;
  cdp.on("Page.screencastFrame", ({ data, sessionId }) => {
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    const file = path.join(framesDir, `f${String(frames.length).padStart(5, "0")}.jpg`);
    fs.writeFileSync(file, Buffer.from(data, "base64"));
    frames.push({ file, t: now() });
  });
  let recording = false;
  const startRecording = async () => {
    recording = true;
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: size.width * scale, maxHeight: size.height * scale, everyNthFrame: 1 });
  };
  // What happens when, for the zoom, cursor and captions: each target's box is read just before the
  // action, so the camera knows where the click lands.
  const events = [];
  const urls = [];
  let t0 = null;
  const since = () => (t0 === null ? 0 : now() - t0);
  const rec = async (pg, s) => {
    if (s.caption !== undefined) events.push({ t: since(), kind: "caption", text: s.caption });
    if (t0 === null) return;
    if (s.goto || s.scroll !== undefined || s.scrollTo) events.push({ t: since(), kind: "break" });
    const sel = s.click ?? s.hover ?? s.type?.[0] ?? s.select?.[0] ?? s.fill?.[0];
    if (!sel) return;
    const loc = pg.locator(sel).first();
    await loc.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
    let box = await loc.boundingBox().catch(() => null);
    // Typing into a wide field: frame where the text appears (its left end), not the whole field.
    if (box && (s.type || s.fill) && box.width > 360) box = { ...box, width: 360 };
    if (box) events.push({ t: since(), kind: "target", box, click: Boolean(s.click), typing: Boolean(s.type), hover: Boolean(s.hover), captioned: Boolean(s.caption), ...(s.zoom !== undefined && { zoom: s.zoom }) });
  };
  for (const [i, step] of cfg.flow.entries()) {
    const urlBefore = page.url();
    const n = events.length;
    await runStep(page, step, rec);
    const added = events.slice(n);
    // A click that opens another page (a tab bar, a nav link) isn't zoomed: zooming in on a tab just to
    // land on a loading screen is what made demos feel jumpy. The camera stays out for the new page.
    const clicked = added.findLast((e) => e.kind === "target" && e.click);
    if (clicked && page.url() !== urlBefore) {
      clicked.zoom = false;
      events.push({ t: clicked.t + 0.15, kind: "break" });
    }
    // Typing takes a while: the camera holds until it's done, not just until it starts.
    const done = Math.max(0, since() - (step.after ?? 0) / 1000);
    for (const e of added) if (e.kind === "target" && !e.click) e.end = Math.max(e.t, done);
    if (step.goto || step.click || step.if) await scanPage(page, `demo step ${i + 1}`);
    // Start after the first page has loaded, so the demo doesn't open on a blank screen.
    if (!recording && step.goto) {
      await page.waitForTimeout(400);
      await startRecording();
      t0 = now();
    }
    urls.push({ t: since(), url: page.url() });
  }
  if (!recording) {
    await startRecording();
    t0 = now();
  }
  await page.waitForTimeout(1200);
  const endAt = now();
  await cdp.send("Page.stopScreencast").catch(() => {});
  await ctx.close();
  if (!frames.length) {
    result.warnings.push("The demo recorded no frames.");
    return;
  }

  const ffmpeg = findFfmpeg();
  if (!ffmpeg) {
    result.warnings.push("ffmpeg not found, so no GIF/MP4 was made. Install it (brew install ffmpeg) and run again.");
    return;
  }
  let input, outWidth = size.width;
  if (cfg.plainDemo) {
    if (events.some((e) => e.kind === "caption")) result.warnings.push("plainDemo is on, so the flow's captions aren't shown.");
    // Frames only arrive when something changes, so give each one its real on-screen time.
    const list = path.join(framesDir, "frames.txt");
    const lines = ["ffconcat version 1.0"];
    frames.forEach((f, i) => {
      const next = i + 1 < frames.length ? frames[i + 1].t : endAt;
      lines.push(`file '${path.basename(f.file)}'`, `duration ${Math.max(next - f.t, 0.001).toFixed(4)}`);
    });
    lines.push(`file '${path.basename(frames.at(-1).file)}'`);
    fs.writeFileSync(list, lines.join("\n") + "\n");
    input = ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list];
  } else {
    const staged = await composeDemo(browser, { frames, events, urls, t0, endAt, size, scale, framesDir });
    input = ["-y", "-loglevel", "error", "-framerate", String(STAGE_FPS), "-i", staged.pattern];
    outWidth = staged.width;
    result.demoZooms = staged.zooms;
  }

  // A phone-sized demo sits in a README at about 300 px wide, so 960 px only adds megabytes.
  const width = cfg.gifWidth ?? (size.width < 600 ? PHONE_GIF_WIDTH : GIF_WIDTH);
  const fps = cfg.gifFps ?? GIF_FPS;
  const gif = path.join(outDir, "demo.gif");
  const mp4 = path.join(workDir, "demo.mp4");
  result.gifFps = makeGif(ffmpeg, input, gif, { width, fps });
  execFileSync(ffmpeg, [...input, "-vf", `fps=30,scale=${outWidth * scale}:-2:flags=lanczos`,
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", mp4]);
  result.files.push(rel(gif));
  result.demoMp4 = rel(mp4);
  result.demoFrames = frames.length;
  const mb = fs.statSync(gif).size / 1e6;
  result.gifMB = Number(mb.toFixed(1));
  if (mb > GIF_MAX_MB) result.warnings.push(`demo.gif is ${mb.toFixed(1)} MB even at ${result.gifFps} fps. Long scrolls over text-heavy pages and videos playing in the page are the usual causes (every pixel changes each frame): scroll less or faster, cut that step, or pause the videos with a click step. For drifting backgrounds, set reducedMotion.`);
}

// GIF defaults: wide enough to stay sharp in a README column, smooth enough that scrolling doesn't stutter.
const GIF_WIDTH = 960;
const PHONE_GIF_WIDTH = 400;
const GIF_FPS = 20;
const GIF_MAX_MB = 8;

/**
 * Encodes the GIF with one palette for the whole clip and ordered (bayer) dithering: gradients stay
 * smooth, and since the dither pattern is fixed, still areas don't change between frames. Only the
 * changed rectangle of each frame is stored, exactly, so old screens never ghost through.
 * (gifski looked nicer on dark gradients but left faint outlines of earlier screens on light pages.)
 * If the file comes out too big, drops to 15 then 12 fps before giving up and warning.
 */
function makeGif(ffmpeg, input, gif, { width, fps }) {
  const encode = (f) =>
    execFileSync(ffmpeg, [...input, "-vf",
      `fps=${f},scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle`,
      "-loop", "0", gif]);
  for (const f of [fps, 15, 12].filter((f, i, all) => f <= fps && all.indexOf(f) === i)) {
    encode(f);
    if (fs.statSync(gif).size / 1e6 <= GIF_MAX_MB) return f;
  }
  return Math.min(fps, 12);
}

const STAGE_FPS = 30;

/**
 * Re-renders the recording on a stage: the app in a window on the hero's backdrop, a camera that zooms
 * in on the moments that matter and eases back out, a cursor that glides to each target and ripples on
 * clicks (a fingertip that shows up for each tap on phones), and the flow's captions. Writes one JPEG per 1/30 s; frames that don't change are copied.
 */
async function composeDemo(browser, { frames, events, urls, t0, endAt, size, scale, framesDir }) {
  const phone = size.width < 600;
  const pad = Math.round(size.width * (phone ? 0.06 : 0.05));
  const bar = phone ? 0 : 36;
  const winW = size.width - 2 * pad;
  const k = winW / size.width;
  const imgH = Math.round(size.height * k);
  // Captions get their own strip under the window, so they never cover the app.
  const capSpace = events.some((e) => e.kind === "caption" && e.text) ? (phone ? 44 : 58) : 0;
  const stage = { width: size.width, height: imgH + bar + 2 * pad + capSpace };
  const toStage = (p) => ({ x: pad + k * p.x, y: pad + bar + k * p.y });
  const duration = endAt - t0;
  const zoom = cfg.zoom !== false;
  const keys = zoom ? planCamera(events, size, { maxZoom: cfg.maxZoom ?? (phone ? 1.3 : 1.4), end: duration }) : [{ t: 0, z: 1, x: 0, y: 0 }];

  const ctx = await browser.newContext({ viewport: stage, deviceScaleFactor: scale });
  const page = await ctx.newPage();
  const win = chrome((await brightness(page, frames[0].file)) > 0.55 ? "light" : "dark");
  let accent = theme.accent;
  const look = path.join(workDir, "look.json");
  if (!accent && fs.existsSync(look)) accent = JSON.parse(fs.readFileSync(look, "utf8")).accent;
  const bg = theme.background ?? stageBg ?? backdrop(accent).css;
  const host = (u) => {
    try {
      const url = new URL(u);
      return (u.startsWith(baseUrl) ? theme.displayUrl : url.host) + (url.pathname === "/" ? "" : url.pathname) + url.search;
    } catch { return theme.displayUrl; }
  };
  const html = `<!doctype html><meta charset="utf-8"><style>
  html,body{margin:0;width:${stage.width}px;height:${stage.height}px;overflow:hidden;background:${bg}}
  #wrap{position:absolute;left:0;top:0;width:${stage.width}px;height:${stage.height}px;transform-origin:0 0}
  #win{position:absolute;left:${pad}px;top:${pad}px;width:${winW}px;border-radius:${phone ? 26 : 12}px;overflow:hidden;
       background:${win.win};box-shadow:0 0 0 1px ${win.line},0 24px 70px rgba(0,0,0,.5)}
  .bar{height:${bar}px;display:${bar ? "flex" : "none"};align-items:center;gap:7px;padding:0 13px;background:${win.bar};
       border-bottom:1px solid ${win.line};box-sizing:border-box}
  .dot{width:11px;height:11px;border-radius:50%}
  #url{margin-left:16px;flex:1;max-width:400px;height:22px;border-radius:6px;background:${win.url};color:${win.urlText};
       font:12px/22px system-ui,-apple-system,sans-serif;padding:0 11px;white-space:nowrap;overflow:hidden}
  #shot{display:block;width:${winW}px;height:${imgH}px}
  #cur{position:absolute;left:0;top:0;width:${Math.round((phone ? 18 : 24) * k)}px;transform-origin:0 0;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))}
  #rip{position:absolute;left:0;top:0;border-radius:50%;border:2px solid rgba(255,255,255,.95);background:rgba(255,255,255,.28);
       box-shadow:0 0 0 1px rgba(0,0,0,.25);opacity:0}
  #tap{position:absolute;left:0;top:0;width:${Math.round(38 * k)}px;height:${Math.round(38 * k)}px;border-radius:50%;box-sizing:border-box;
       background:rgba(150,150,160,.5);border:2px solid rgba(255,255,255,.9);box-shadow:0 2px 10px rgba(0,0,0,.35);opacity:0}
  #cap{position:absolute;left:50%;bottom:${Math.round(capSpace ? (pad + capSpace) / 2 - (phone ? 17 : 24) : pad * 0.42)}px;transform:translateX(-50%);padding:${phone ? "8px 16px" : "12px 28px"};
       border-radius:999px;background:rgba(12,12,14,.84);color:#fff;border:1px solid rgba(255,255,255,.14);
       font:600 ${phone ? 16 : 27}px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:-.01em;white-space:nowrap;
       box-shadow:0 10px 30px rgba(0,0,0,.35);opacity:0}
  </style>
  <div id="wrap"><div id="win"><div class="bar"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span><span class="dot" style="background:#28c840"></span><div id="url"></div></div><img id="shot"></div>
  <div id="rip"></div><div id="tap"></div>
  <svg id="cur" viewBox="0 0 14 21"><path d="M1 1v16.2l4.1-3.9 2.9 6.6 2.6-1.1-2.8-6.5h5.6z" fill="#fff" stroke="#111" stroke-width="1.2" stroke-linejoin="round"/></svg></div>
  <div id="cap"></div>
  <script>
  const $ = (id) => document.getElementById(id);
  window.show = async (s) => {
    if ($("shot").dataset.src !== s.src) { $("shot").src = s.src; $("shot").dataset.src = s.src; await $("shot").decode().catch(() => {}); }
    $("wrap").style.transform = "translate(" + s.tx + "px," + s.ty + "px) scale(" + s.z + ")";
    $("url").textContent = s.url;
    const c = s.cursor;
    $("cur").style.opacity = c ? c.opacity : 0;
    if (c) $("cur").style.transform = "translate(" + c.x + "px," + c.y + "px) scale(" + (c.press ? 0.86 : 1) + ")";
    const f = s.tap, half = ${Math.round(38 * k) / 2};
    $("tap").style.opacity = f ? f.opacity : 0;
    if (f) $("tap").style.transform = "translate(" + (f.x - half) + "px," + (f.y - half) + "px) scale(" + f.scale + ")";
    const p = c || f;
    const r = p ? p.ripple : null;
    $("rip").style.opacity = r === null ? 0 : 0.95 * (1 - r);
    if (r !== null) { const d = (${phone ? "36 + 34" : "14 + 40"} * r) * ${k}; $("rip").style.width = $("rip").style.height = d + "px"; $("rip").style.transform = "translate(" + (p.x - d / 2) + "px," + (p.y - d / 2) + "px)"; }
    $("cap").style.opacity = s.cap ? s.cap.opacity : 0;
    if (s.cap) $("cap").textContent = s.cap.text;
  };
  </script>`;
  fs.writeFileSync(path.join(framesDir, "stage.html"), html);
  await page.goto("file://" + path.join(framesDir, "stage.html"), { waitUntil: "load" });

  const outDir2 = path.join(framesDir, "stage");
  fs.mkdirSync(outDir2, { recursive: true });
  const n = Math.max(1, Math.ceil(duration * STAGE_FPS));
  let fi = 0, prevKey = null, prevFile = null;
  for (let i = 0; i < n; i++) {
    const t = i / STAGE_FPS;
    while (fi + 1 < frames.length && frames[fi + 1].t - t0 <= t) fi++;
    const cam = cameraAt(keys, t);
    const { tx, ty, z } = stageTransform(cam, stage, toStage);
    const cur = phone ? null : cursorAt(events, t, size); // a mouse pointer makes no sense on a phone
    const touch = phone ? tapAt(events, t) : null;
    const cursor = cur && { ...toStage(cur), opacity: cur.opacity, ripple: cur.ripple, press: cur.press };
    const url = host(urls.findLast((u) => u.t <= t)?.url ?? urls[0]?.url ?? baseUrl);
    const state = { src: path.basename(frames[fi].file), tx: +tx.toFixed(2), ty: +ty.toFixed(2), z: +z.toFixed(4), url,
      cursor: cursor && { x: +cursor.x.toFixed(1), y: +cursor.y.toFixed(1), opacity: +cursor.opacity.toFixed(2), ripple: cursor.ripple === null ? null : +cursor.ripple.toFixed(2), press: cursor.press },
      tap: touch && { x: +toStage(touch).x.toFixed(1), y: +toStage(touch).y.toFixed(1), opacity: +touch.opacity.toFixed(2), scale: +touch.scale.toFixed(3), ripple: touch.ripple === null ? null : +touch.ripple.toFixed(2) },
      cap: (() => { const c = captionAt(events, t, duration); return c && { text: c.text, opacity: +c.opacity.toFixed(2) }; })() };
    const file = path.join(outDir2, `c${String(i).padStart(5, "0")}.jpg`);
    const key = JSON.stringify(state);
    if (key === prevKey) fs.copyFileSync(prevFile, file);
    else {
      await page.evaluate((s) => window.show(s), state);
      await page.screenshot({ path: file, type: "jpeg", quality: 92 });
    }
    prevKey = key;
    prevFile = file;
  }
  await ctx.close();
  return { pattern: path.join(outDir2, "c%05d.jpg"), width: stage.width, zooms: keys.filter((k2, j) => k2.z === 1 && keys[j + 1]?.z > 1).length };
}

// rec(page, step), when given, runs before each step: the demo uses it to note where actions land.
async function runStep(page, s, rec) {
  if (rec) await rec(page, s);
  if (s.if) {
    // Conditional steps, e.g. log in only when the login form is showing.
    const shown = await page.locator(s.if).first().isVisible({ timeout: 2000 }).catch(() => false);
    if (shown) for (const t of s.then ?? []) await runStep(page, t, rec);
    return;
  }
  if (s.goto) await page.goto(urlFor(s.goto), { waitUntil: "networkidle", timeout: 90_000 });
  else if (s.wait) await page.waitForTimeout(s.wait);
  else if (s.click) await page.locator(s.click).first().click();
  else if (s.hover) await page.locator(s.hover).first().hover();
  else if (s.type) await page.locator(s.type[0]).first().pressSequentially(s.type[1], { delay: 60 });
  else if (s.select) await page.locator(s.select[0]).first().selectOption(s.select[1]);
  else if (s.fill) await page.locator(s.fill[0]).first().fill(s.fill[1]);
  else if (s.upload) await page.locator(s.upload[0]).first().setInputFiles(path.resolve(repoRoot, s.upload[1]));
  else if (s.press) await page.keyboard.press(s.press);
  else if (s.scroll !== undefined) await smoothScroll(page, s.scroll, s.duration ?? 1200);
  else if (s.scrollTo) {
    // Put the element near the top of the view (offset = px of space above it).
    await page.locator(s.scrollTo).first().evaluate((el, offset) => {
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - offset, behavior: "instant" });
    }, s.offset ?? 80);
  }
  if (s.after) await page.waitForTimeout(s.after);
}

async function smoothScroll(page, dy, ms) {
  const steps = Math.max(1, Math.round(ms / 16));
  await page.mouse.move(640, 400);
  // Total scroll offset of the page and every scrollable box under the mouse.
  const offset = () =>
    page.evaluate(() => {
      let total = window.scrollY;
      for (let el = document.elementFromPoint(640, 400); el; el = el.parentElement) total += el.scrollTop;
      return total;
    });
  const before = await offset().catch(() => null);
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, dy / steps);
    await page.waitForTimeout(16);
  }
  const after = await offset().catch(() => null);
  if (before !== null && after !== null && Math.abs(after - before) < 5) {
    result.warnings.push(`A scroll of ${dy}px on ${page.url()} didn't move the page (it may be too short). The demo shows a still frame there: drop that step.`);
  }
}

function findFfmpeg() {
  for (const c of ["ffmpeg", "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"]) {
    try {
      execFileSync(c, ["-version"], { stdio: "ignore" });
      return c;
    } catch {}
  }
  return null;
}

// ---------------------------------------------------------------- utils

function rel(p) {
  return path.relative(repoRoot, p);
}
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
function fail(msg) {
  console.error(`shipshape capture: ${msg}`);
  process.exit(1);
}

// ---------------------------------------------------------------- run

async function main() {
  let server;
  try {
    if (frameOnly && !fs.readdirSync(rawDir).some((f) => f.endsWith(".png"))) fail("--frame-only, but .shipshape/raw has no screenshots yet. Run a normal capture first.");
    if (!frameOnly) server = await startServer(cfg.start);
    const browser = await chromium.launch();
    try {
      if (!demoOnly) {
        if (!frameOnly) await capturePages(browser);
        await frameImages(browser);
      }
      if (cfg.flow?.length && !noDemo && !frameOnly) await recordDemo(browser);
      else if (demoOnly) result.warnings.push("--demo-only, but the config has no flow.");
    } finally {
      await browser.close();
    }
  } finally {
    stopServer(server);
  }

  if (result.privacy.length)
    result.warnings.push(`Possible personal data on screen (${result.privacy.length}): see "privacy". Swap in sample data, hide it, or drop the page before using these images.`);
  fs.writeFileSync(path.join(workDir, "capture-result.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
}

await main();

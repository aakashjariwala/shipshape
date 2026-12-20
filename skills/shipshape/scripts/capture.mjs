#!/usr/bin/env node
// Captures README visuals for a web app: raw screenshots, framed screenshots, labeled close-ups of
// single features, a hero image, a GitHub social preview card and a demo GIF/MP4.
//
//   node capture.mjs <path/to/.shipshape/capture.json> [--only=home,stats] [--no-demo]
//
// --only     retake just these pages and features (others keep their last screenshots); hero and social card are
//            remade only if the hero page is in the list
// --no-demo  skip the demo GIF/MP4
// --demo-only  just remake the demo GIF/MP4 (screenshots, hero and social card stay as they are)
// --frame-only  re-frame the last raw screenshots (.shipshape/raw) without starting the app: for a new
//               look or theme. Skips the demo.
//
// Paths in the config are relative to the repo root (the folder that holds .shipshape/).

import { chromium, devices } from "playwright";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createApp, findFfmpeg } from "./app.mjs";
import { cropFeature, featureColors, featureHtml, featurePage, featureProblem, featureWarnings, fontCss, layoutFeature, measureLabels, readCrop, sidesFor } from "./features.mjs";
import { accentFromColors, accentFromPixels, backdrop, chrome } from "./look.mjs";
import { scanImages } from "./ocr.mjs";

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
const { urlFor, prepareContext, startServer, stopServer, runStep, scanPage, errorPage, serverLog } = createApp({ cfg, repoRoot, workDir, baseUrl, result, fail });
const allPages = cfg.pages ?? [{ name: "home", path: "/" }];
const pagesToTake = only ? allPages.filter((p) => only.includes(p.name)) : allPages;
const allFeatures = cfg.features ?? [];
const featureTrouble = featureProblem(allFeatures, allPages);
if (featureTrouble) fail(featureTrouble);
const featuresToTake = only ? allFeatures.filter((f) => only.includes(f.name)) : allFeatures;
const unknown = only?.filter((n) => ![...allPages, ...allFeatures].some((p) => p.name === n)) ?? [];
if (unknown.length) fail(`--only names something that isn't in the config: ${unknown.join(", ")}`);

// ---------------------------------------------------------------- screenshots

/** Open a page from the config and run its steps, so it's ready to be photographed. */
async function openPage(page, p, where) {
  const res = await page.goto(urlFor(p.path, p.baseUrl), { waitUntil: "networkidle", timeout: 90_000 });
  const broken = p.before?.length ? await errorPage(page, res, 500) : null;
  if (broken) throw new Error(`${where}: the app answered ${broken}. End of .shipshape/server.log:\n${serverLog()}`);
  // What to wait for can sit behind the "before" steps (a login): then it's waited for again after them.
  const steps = p.before ?? [];
  const behindSteps = p.waitFor && steps.length && !(await page.waitForSelector(p.waitFor, { timeout: 8000 }).catch(() => null));
  const waitFor = async () => {
    await page.waitForSelector(p.waitFor, { timeout: (await errorPage(page, res)) ? 2000 : 30_000 }).catch(async (e) => {
      const error = await errorPage(page, res);
      if (error) throw new Error(`${where}: the app answered ${error}, so waitFor "${p.waitFor}" never showed. End of .shipshape/server.log:\n${serverLog()}`);
      throw new Error(`${where}: waitFor "${p.waitFor}" never became visible. ` +
        `Check the selector or drop waitFor and use settleMs.\n${e.message}`);
    });
  };
  if (p.waitFor && !steps.length) await waitFor();
  for (const step of steps) await runStep(page, step).catch((e) => { throw new Error(`${where}, before: ${e.message}`); });
  if (behindSteps) await waitFor();
  await page.waitForTimeout(p.settleMs ?? 1200);
  return res;
}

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
      const res = await openPage(page, p, `${p.name} (${kind}, ${p.path})`);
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

// Close-ups of one feature each (features.mjs). Taken at 4x, since a crop is shown bigger than it is in the app.
const FEATURE_DPR = 4;
async function captureFeatures(browser) {
  const ctx = await prepareContext(await browser.newContext({ deviceScaleFactor: FEATURE_DPR, colorScheme }));
  const fonts = new Map(); // url → file, so the labels can use the app's own font
  ctx.on("response", (r) => {
    if (r.request().resourceType() === "font" && !fonts.has(r.url())) r.body().then((b) => fonts.set(r.url(), b)).catch(() => {});
  });
  for (const f of featuresToTake) {
    const p = featurePage(f, allPages), where = `feature "${f.name}"`, file = path.join(rawDir, `feature-${f.name}.png`);
    const page = await ctx.newPage();
    // One close-up that can't be taken shouldn't cost the rest of the run.
    try {
      await page.setViewportSize(f.viewport ?? (p.phone ? { width: 393, height: 797 } : cfg.desktopViewport ?? { width: 1440, height: 900 }));
      const res = await openPage(page, p, `${where} (${p.path})`);
      if (await checkForErrors(page, p, p.before.length ? null : res?.status()) === "debug") {
        fs.rmSync(file, { force: true });
        continue;
      }
      const shot = await cropFeature(page, p, file, FEATURE_DPR);
      await scanPage(page, where, shot.text);
      delete shot.text;
      shot.fonts = await fontCss(page, shot.font, fonts);
      fs.writeFileSync(file.replace(/png$/, "json"), JSON.stringify(shot));
    } catch (e) {
      fs.rmSync(file, { force: true });
      result.warnings.push(`${e.message.startsWith(where) ? "" : `${where}: `}${e.message.split("\n")[0].replace(/\.$/, "")}. This close-up was NOT made: fix it and run again with --only=${f.name}.`);
    } finally {
      await page.close();
    }
  }
  await ctx.close();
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

  for (const f of featuresToTake) {
    const raw = path.join(rawDir, `feature-${f.name}.png`), info = raw.replace(/png$/, "json");
    if (!fs.existsSync(raw) || !fs.existsSync(info)) continue;
    const shot = JSON.parse(fs.readFileSync(info, "utf8")), labels = f.labels ?? [];
    if (shot.targets.length !== labels.length) fail(`feature "${f.name}" has ${labels.length} labels but was taken with ${shot.targets.length}. Retake it: --only=${f.name}`);
    const { color, blends, ink } = await readCrop(page, dataUri(raw), shot);
    const sides = sidesFor(shot, shot.targets, ink, labels.map((l) => l.side));
    const layout = layoutFeature(shot, await measureLabels(page, labels, sides, shot), sides);
    result.warnings.push(...featureWarnings(f, layout, shot, ink));
    await renderTo(page, featureHtml(f, shot, layout, featureColors(color, shot.color, accent), dataUri(raw), blends), path.join(outDir, `feature-${f.name}.png`), { omitBackground: true });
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
    const twin = path.join(outDir, `${hero.names[0]}.png`);
    if (!hero.mobile && fs.existsSync(twin)) result.warnings.push(`hero.png is the same screen as ${rel(twin)} (no phone shot to pair it with). Use hero.png in the README and delete ${rel(twin)}.`);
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
  // "desktop": false with "mobile": false is a still drawn outside the browser (a game, a native app): use it as is.
  const of = pages.find((p) => p.name === name);
  const desktop = (of?.desktop !== false || of?.mobile === false) && raw(name, "desktop");
  if (desktop) return { names: [name], desktop, mobile: raw(name, "mobile"), displayUrl: of?.displayUrl };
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
  // A stage 885.6 px high would end in a half-covered row: a pale line along the bottom edge.
  await page.evaluate(() => { const st = document.querySelector("#stage"), r = st.getBoundingClientRect(); st.style.boxSizing = "border-box"; st.style.height = Math.ceil(r.height) + "px"; });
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
  for (const [i, step] of cfg.flow.entries()) {
    await runStep(page, step);
    if (step.goto || step.click || step.if) await scanPage(page, `demo step ${i + 1}`);
    // Start after the first page has loaded, so the demo doesn't open on a blank screen.
    if (!recording && step.goto) {
      await page.waitForTimeout(400);
      await startRecording();
    }
  }
  if (!recording) await startRecording();
  await page.waitForTimeout(1200);
  const endAt = now();
  await cdp.send("Page.stopScreencast").catch(() => {});
  await ctx.close();
  if (!frames.length) {
    result.warnings.push("The demo recorded no frames.");
    return;
  }
  // The text scan sees each step's page; this reads what the recording itself shows, about once a second.
  const picked = frames.reduce((a, f) => (a.length && f.t - a.at(-1).t < 1 ? a : [...a, f]), []).slice(0, 15);
  await readImagesForPrivacy(picked.map((f) => f.file), (file) => `demo at ${(picked.find((f) => f.file === file).t - frames[0].t).toFixed(1)}s`);

  const ffmpeg = findFfmpeg();
  if (!ffmpeg) {
    result.warnings.push("ffmpeg not found, so no GIF/MP4 was made. Install it (brew install ffmpeg) and run again.");
    return;
  }
  // Frames only arrive when something changes, so give each one its real on-screen time.
  const list = path.join(framesDir, "frames.txt");
  const lines = ["ffconcat version 1.0"];
  frames.forEach((f, i) => {
    const next = i + 1 < frames.length ? frames[i + 1].t : endAt;
    lines.push(`file '${path.basename(f.file)}'`, `duration ${Math.max(next - f.t, 0.001).toFixed(4)}`);
  });
  lines.push(`file '${path.basename(frames.at(-1).file)}'`);
  fs.writeFileSync(list, lines.join("\n") + "\n");

  // A phone-sized demo sits in a README at about 300 px wide, so 960 px only adds megabytes.
  const width = cfg.gifWidth ?? (size.width < 600 ? PHONE_GIF_WIDTH : GIF_WIDTH);
  const fps = cfg.gifFps ?? GIF_FPS;
  const gif = path.join(outDir, "demo.gif");
  const mp4 = path.join(workDir, "demo.mp4");
  const input = ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list];
  result.gifFps = makeGif(ffmpeg, input, gif, { width, fps });
  execFileSync(ffmpeg, [...input, "-vf", `fps=30,scale=${size.width * scale}:-2:flags=lanczos`,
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

// ---------------------------------------------------------------- utils

function rel(p) {
  return path.relative(repoRoot, p);
}
function fail(msg) {
  console.error(`shipshape capture: ${msg}`);
  process.exit(1);
}

/**
 * Reads the text inside the images (ocr.mjs) and adds what the page-text scan couldn't see to `privacy`:
 * numbers in charts, text in photos, and stills that were drawn outside the browser.
 */
async function readImagesForPrivacy(files, label) {
  if (!files.length) return;
  const { privacy, warning } = await scanImages(files, { allow: cfg.privacy?.allow ?? [], known: result.privacy, label });
  result.privacy.push(...privacy);
  if (warning && !result.warnings.includes(warning)) result.warnings.push(warning);
  result.imagesRead = (result.imagesRead ?? 0) + (warning ? 0 : files.length);
}

/** The raw screenshots behind this run's images: pages (taken now, or stills dropped into raw/) and close-ups. */
function rawShots() {
  const names = [...pagesToTake.flatMap((p) => [`${p.name}-desktop`, `${p.name}-mobile`]), ...featuresToTake.map((f) => `feature-${f.name}`)];
  return names.map((n) => path.join(rawDir, `${n}.png`)).filter((f) => fs.existsSync(f));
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
        if (!frameOnly && featuresToTake.length) await captureFeatures(browser);
        await frameImages(browser);
        await readImagesForPrivacy(rawShots(), (f) => path.basename(f, ".png").replace(/-(desktop|mobile)$/, " ($1)").replace(/^feature-(.*)$/, 'feature "$1"'));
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

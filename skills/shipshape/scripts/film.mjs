#!/usr/bin/env node
// The demo film: a short video planned shot by shot from real pieces of the app. How to plan one: FILM.md.
//
//   node film.mjs cut     run .shipshape/film/cuts.mjs against the app: cutouts, their boxes, the app's fonts
//   node film.mjs sheet   draw the film as a sheet of frames and check it
//                         --from=4 --to=5.2  one move, up close      --at=4.7  one frame, full size
//   node film.mjs render  write docs/readme/demo.avif, demo.webp (for older browsers) and .shipshape/demo.mp4
//
// --config=<path>  the capture config to take the app's start command from (default .shipshape/capture.json)
// The film itself is .shipshape/film/film.html: a page with DUR (seconds) and render(t).

import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createApp, findFfmpeg } from "./app.mjs";
import { filmChecks } from "./film-checks.mjs";
import { scanImages } from "./ocr.mjs";
import { animatedWebp } from "./webp.mjs";

const args = process.argv.slice(2);
const opt = (n) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const mode = args.find((a) => !a.startsWith("--"));
if (!["cut", "sheet", "render"].includes(mode)) fail("say what to do: cut, sheet or render");
const configPath = path.resolve(opt("config") ?? ".shipshape/capture.json");
if (!fs.existsSync(configPath)) fail(`No config at ${configPath}. The film uses its start command and sample data.`);
const cfg = JSON.parse(fs.readFileSync(configPath, "utf8"));
const repoRoot = path.resolve(path.dirname(configPath), "..");
const workDir = path.join(repoRoot, ".shipshape");
const filmDir = path.join(workDir, "film"), partsDir = path.join(filmDir, "parts"), framesDir = path.join(filmDir, "frames");
const KIT = new URL("../templates/film/kit.js", import.meta.url).pathname;
const STAGE = { width: 1920, height: 1080 };
const README_WIDTH = 1120, README_FPS = 30, MP4_FPS = 60, MAX_MB = 8;
const result = { files: [], warnings: [], privacy: [] };
const rel = (p) => path.relative(repoRoot, p);

// ---------------------------------------------------------------- cut

async function cutParts() {
  const file = path.join(filmDir, "cuts.mjs");
  if (!fs.existsSync(file)) fail(`No ${rel(file)}. Start from templates/film/cuts.example.mjs.`);
  const film = await import(pathToFileURL(file));
  if (typeof film.default !== "function") fail("cuts.mjs needs a default export: async ({ page, open, cut, step, boxes, letters }) => { … }");
  const { viewport = { width: 390, height: 844 }, dpr = 4 } = film;
  const start = cfg.start && { ...cfg.start, env: { ...cfg.start.env, ...film.env } };
  // localhost, not 127.0.0.1: Next.js dev refuses its own scripts to other hosts, and then clicks silently do nothing.
  const baseUrl = (film.baseUrl ?? cfg.baseUrl ?? `http://localhost:${cfg.start?.port ?? 3000}`).replace(/\/$/, "").replace("//127.0.0.1", "//localhost");
  const { urlFor, prepareContext, startServer, stopServer, runStep, scanPage, errorPage, serverLog } = createApp({ cfg, repoRoot, workDir, baseUrl, result, fail });
  fs.rmSync(partsDir, { recursive: true, force: true });
  fs.mkdirSync(partsDir, { recursive: true });
  await film.setup?.({ repoRoot, filmDir, env: start?.env ?? {} });
  let server, browser;
  try {
    server = await startServer(start);
    browser = await chromium.launch();
    const ctx = await prepareContext(await browser.newContext({ viewport, deviceScaleFactor: dpr, colorScheme: cfg.colorScheme ?? "dark" }));
    const page = await ctx.newPage();
    const fonts = new Map(); // url -> saved file, so headlines can use the app's own font
    page.on("response", async (r) => {
      if (r.request().resourceType() !== "font" || fonts.has(r.url())) return;
      const name = `font-${fonts.size}${path.extname(new URL(r.url()).pathname) || ".woff2"}`;
      fonts.set(r.url(), name);
      await r.body().then((b) => fs.writeFileSync(path.join(partsDir, name), b)).catch(() => fonts.delete(r.url()));
    });
    const boxes = {}, faces = new Map(), shots = new Map(), trouble = new Set();
    page.on("pageerror", (e) => trouble.add(e.message.split("\n")[0]));
    page.on("console", (m) => m.type() === "error" && trouble.add(m.text().split("\n")[0].slice(0, 200)));
    const open = async (p, waitFor) => {
      const res = await page.goto(urlFor(p), { waitUntil: "networkidle", timeout: 90_000 }), broken = await errorPage(page, res);
      if (broken) throw new Error(`open("${p}"): the app answered ${broken}`);
      if (waitFor) await page.waitForSelector(waitFor, { timeout: 30_000 }).catch(() => { throw new Error(`open("${p}"): "${waitFor}" never became visible`); });
      // No blinking carets or half-finished transitions in a cutout. Transitions stay on but take no time: some
      // menus attach their click handlers when the opening transition ends, and with none they never do.
      await page.addStyleTag({ content: "*,*::before,*::after{caret-color:transparent!important;transition-duration:.01ms!important;transition-delay:0s!important;animation-duration:0s!important;animation-delay:0s!important}" });
      await page.evaluate(() => document.fonts.ready.then(() => {}));
      await page.waitForTimeout(300);
    };
    /** Screenshot the first match of `selector` as `name`. `parts` ({ key: selector inside it }) are measured too:
        BOX[name][key] = [x, y, w, h]. "text=flow 71" measures just those words, inside a longer line, and "iframe >> li:last-child"
        something inside a frame. pad keeps focus rings and shadows around the element. The mouse is moved away
        first, so a click doesn't leave a hover color behind; keepMouse leaves it there, for menus and tooltips. */
    const cut = async (name, selector, parts = {}, { pad = 0, keepMouse = false } = {}) => {
      for (const k of Object.keys(parts)) if (["w", "h", "dpr"].includes(k)) throw new Error(`cut "${name}": "${k}" is taken (it's the cutout's own size), call that part something else`);
      if (!keepMouse) await page.mouse.move(0, 0);
      const el = page.locator(selector).first();
      await el.waitFor({ state: "visible", timeout: 10_000 }).catch(() => { throw new Error(`cut "${name}": nothing visible matches ${selector} on ${page.url()}`); });
      await el.scrollIntoViewIfNeeded();
      const b = await el.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }; });
      const clip = { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad) };
      clip.width = b.x + b.width + pad - clip.x;
      clip.height = b.y + b.height + pad - clip.y;
      await scanPage(page, `cutout ${name}`);
      const png = await page.screenshot({ path: path.join(partsDir, `${name}.png`), clip, fullPage: true, animations: "disabled" });
      const twin = [...shots].find(([, b]) => b.equals(png))?.[0];
      if (twin) result.warnings.push(`"${name}" is identical to "${twin}". If something was supposed to change in between, the click didn't work: see "pageErrors" and .shipshape/server.log.`);
      shots.set(name, png);
      const framed = {}, inFrame = Object.entries(parts).filter(([, sel]) => sel.includes(" >> "));
      for (const [key, sel] of inFrame) {
        const [frame, ...rest] = sel.split(" >> ");
        const r = await el.frameLocator(frame).locator(rest.join(" >> ")).first().boundingBox({ timeout: 5000 }).catch(() => null);
        if (!r) throw new Error(`cut "${name}": not found inside ${selector}: ${key} (${sel})`);
        const [sx, sy] = await page.evaluate(() => [scrollX, scrollY]);
        framed[key] = [r.x + sx - clip.x, r.y + sy - clip.y, r.width, r.height].map((v) => Math.round(v * 100) / 100);
      }
      const measured = await el.evaluate((root, { parts, clip }) => {
        const out = {}, missing = [];
        const measure = (key, box) => { const r = box.getBoundingClientRect(); out[key] = [r.x + scrollX - clip.x, r.y + scrollY - clip.y, r.width, r.height].map((v) => Math.round(v * 100) / 100); };
        for (const [key, sel] of Object.entries(parts)) {
          if (sel.startsWith("text=")) {
            const want = sel.slice(5), walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            let n;
            while ((n = walk.nextNode()) && !n.data.includes(want));
            if (!n) { missing.push(`${key} (${sel})`); continue; }
            const g = document.createRange();
            g.setStart(n, n.data.indexOf(want));
            g.setEnd(n, n.data.indexOf(want) + want.length);
            measure(key, g);
            continue;
          }
          const n = root.matches(sel) ? root : root.querySelector(sel);
          if (!n) { missing.push(`${key} (${sel})`); continue; }
          // Text gets the box of its words, not of the block they sit in.
          const box = n.childElementCount || !n.textContent.trim() || /^(BUTTON|A|IMG|INPUT|TEXTAREA|SELECT)$/.test(n.tagName) || getComputedStyle(n).backgroundColor !== "rgba(0, 0, 0, 0)" ? n : (() => { const g = document.createRange(); g.selectNodeContents(n); return g; })();
          measure(key, box);
        }
        return { out, missing };
      }, { parts: Object.fromEntries(Object.entries(parts).filter(([, sel]) => !sel.includes(" >> "))), clip });
      if (measured.missing.length) throw new Error(`cut "${name}": not found inside ${selector}: ${measured.missing.join(", ")}`);
      boxes[name] = { w: clip.width, h: clip.height, dpr, ...measured.out, ...framed };
      for (const f of await page.evaluate(() => [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } }).filter((r) => r instanceof CSSFontFaceRule).map((r) => ({ css: r.cssText, base: r.parentStyleSheet.href ?? location.href })))) faces.set(f.css, f);
    };
    /** Where each letter of `text` ends in a field, for a typing shot: { x, y, ends }, from the field's corner. */
    const letters = (selector, text) => page.locator(selector).first().evaluate((el, s) => {
      const c = getComputedStyle(el), g = document.createElement("canvas").getContext("2d");
      g.font = `${c.fontStyle} ${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
      if (c.letterSpacing !== "normal") g.letterSpacing = c.letterSpacing;
      return { x: parseFloat(c.paddingLeft) + parseFloat(c.borderLeftWidth), y: parseFloat(c.paddingTop) + parseFloat(c.borderTopWidth), ends: [...s].map((_, i) => g.measureText([...s].slice(0, i + 1).join("")).width) };
    }, text);
    try {
      await film.default({ page, open, cut, boxes, letters, step: (s) => runStep(page, s) });
    } catch (e) {
      // A dead click shows up later as a missing element, so say what the page and the server were complaining about.
      stopServer(server);
      fail(`${e.message}\n\nPage errors:\n${[...trouble].slice(-8).join("\n") || "(none)"}\n\nEnd of .shipshape/server.log:\n${serverLog()}`);
    }
    if (trouble.size) result.pageErrors = [...trouble].slice(0, 8);
    await page.waitForTimeout(200);
    const css = [...faces.values()].flatMap(({ css, base }) => {
      const url = css.match(/url\(["']?([^"')]+)/)?.[1], saved = url && fonts.get(new URL(url, base).href);
      return saved ? [css.replace(/src:[^;}]+/, `src: url("${saved}")`)] : [];
    });
    fs.writeFileSync(path.join(partsDir, "fonts.css"), css.join("\n"));
    fs.writeFileSync(path.join(partsDir, "boxes.js"), `window.BOX = ${JSON.stringify(boxes, null, 1)};\n`);
    fs.copyFileSync(KIT, path.join(filmDir, "kit.js"));
    const body = await page.evaluate(() => { const c = getComputedStyle(document.body), clear = (b) => /^rgba\(.*, 0\)$/.test(b); return { background: clear(c.backgroundColor) ? (clear(getComputedStyle(document.documentElement).backgroundColor) ? "rgb(255, 255, 255)" : getComputedStyle(document.documentElement).backgroundColor) : c.backgroundColor, color: c.color, font: c.fontFamily }; });
    Object.assign(result, { page: body, fonts: [...new Set(css.map((c) => c.match(/font-family:\s*([^;]+)/)?.[1]))], boxes });
    const cutouts = Object.keys(boxes).map((n) => path.join(partsDir, `${n}.png`)).filter((f) => fs.existsSync(f));
    result.files.push(...cutouts.map(rel));
    // What the text scan can't see: text inside the cutouts themselves (charts, photos, uploads).
    const read = await scanImages(cutouts, { allow: cfg.privacy?.allow ?? [], known: result.privacy, label: (f) => `cutout ${path.basename(f, ".png")}` });
    result.privacy.push(...read.privacy);
    if (read.warning) result.warnings.push(read.warning);
    await overview(browser, boxes, body.background);
  } finally {
    await browser?.close();
    stopServer(server);
  }
}

/** Every cutout on one image, so one look shows whether they're right. */
async function overview(browser, boxes, background) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } }), file = path.join(partsDir, "overview.html");
  fs.writeFileSync(file, `<body style="margin:0;padding:16px;background:${background};display:flex;flex-wrap:wrap;gap:18px;align-items:flex-start;font:13px monospace;color:#888">${Object.entries(boxes).map(([n, b]) => `<div>${n} ${Math.round(b.w)}x${Math.round(b.h)}<br><img src="${n}.png" style="width:${Math.min(b.w, 660)}px;outline:1px dashed #8885"></div>`).join("")}`);
  await page.goto(pathToFileURL(file).href);
  await page.screenshot({ path: path.join(filmDir, "parts.png"), fullPage: true });
  await page.close();
  fs.rmSync(file);
  result.look = rel(path.join(filmDir, "parts.png"));
}

// ---------------------------------------------------------------- film

async function openFilm(browser) {
  const page = await browser.newPage({ viewport: STAGE });
  page.on("pageerror", (e) => result.errors.add(e.message));
  page.on("requestfailed", (r) => result.errors.add(`couldn't load ${r.url().split("/film/").pop()}`));
  await page.goto(pathToFileURL(path.join(filmDir, "film.html")).href);
  const ok = await page.evaluate(() => typeof render === "function" && typeof DUR === "number" && typeof probe === "function").catch(() => false);
  if (!ok) fail(`film.html needs DUR, render(t) and kit.js.\n${[...result.errors].join("\n")}`);
  await page.evaluate(async () => {
    for (const f of document.fonts) await f.load().catch(() => {});
    await Promise.all(Object.keys(window.BOX ?? {}).filter((n) => window.BOX[n]?.dpr).map((n) => { const i = new Image(); i.src = `parts/${n}.png`; return i.decode(); }));
    await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
    render(0);
  });
  await page.waitForTimeout(250);
  return page;
}
const draw = async (page, t) => {
  await page.evaluate((t) => render(t), t);
  return page.screenshot({ type: "jpeg", quality: 96 });
};
/** Run job(page, i) for i in 0..n-1 on a few pages at once. */
async function inParallel(browser, n, job) {
  const workers = Math.max(2, Math.min(6, Math.floor(os.cpus().length / 2))), list = Array.from({ length: n });
  await Promise.all(list.slice(0, workers).map(async (_, w) => {
    const page = await openFilm(browser);
    for (let i = w; i < n; i += workers) list[i] = await job(page, i);
    await page.close();
  }));
  return list;
}

async function sheet() {
  const browser = await chromium.launch();
  try {
    const first = await openFilm(browser), dur = await first.evaluate(() => DUR);
    if (opt("at")) {
      const file = path.join(filmDir, `frame-${opt("at")}.jpg`);
      fs.writeFileSync(file, await draw(first, Number(opt("at"))));
      result.look = rel(file);
      return;
    }
    const from = Number(opt("from") ?? 0), to = Math.min(Number(opt("to") ?? dur), dur), close = opt("from") || opt("to"), cols = close ? 4 : 3, count = close ? 16 : 18;
    const shots = [];
    for (let i = 0; i < count; i++) { const t = from + ((to - from) * i) / (count - 1); shots.push({ t, img: await draw(first, t) }); }
    const page = await browser.newPage({ viewport: { width: 1800, height: 900 } });
    await page.setContent(`<body style="margin:0;background:#777;display:grid;grid-template-columns:repeat(${cols},1fr);gap:6px;font:600 15px monospace">${shots.map((s) => `<div style="position:relative"><img src="data:image/jpeg;base64,${s.img.toString("base64")}" style="width:100%;display:block"><b style="position:absolute;left:0;top:0;background:#000;color:#fff;padding:2px 6px">${s.t.toFixed(2)}</b></div>`).join("")}`);
    const file = path.join(filmDir, close ? `move-${from}-${to}.jpg` : "sheet.jpg");
    await page.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 88 });
    result.look = rel(file);
    if (!close) {
      const samples = await inParallel(browser, Math.round(dur * 10) + 1, sample(dur));
      result.warnings.push(...filmChecks(samples, dur));
      result.note = "These checks miss most mistakes. Look at sheet.jpg, then at each change of shot with --from/--to, even when there are no warnings.";
    }
  } finally {
    await browser.close();
  }
}

/** One moment for filmChecks: what's on stage, how much of it isn't background, and a tiny copy of the picture. */
const sample = (dur) => async (page, i) => {
  const t = Math.min(i / 10, dur);
  await page.evaluate((t) => render(t), t);
  const png = await page.screenshot({ type: "png", scale: "css" });
  const { ink, pic } = await page.evaluate(async (b64) => {
    const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob(), { resizeWidth: 192, resizeHeight: 108, resizeQuality: "medium" });
    const g = new OffscreenCanvas(192, 108).getContext("2d", { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, 192, 108).data;
    let n = 0; const pic = [];
    for (let y = 0; y < 108; y++) for (let x = 0; x < 192; x++) {
      const k = (y * 192 + x) * 4, e = y * 192 * 4; // compare with the left edge of the same row, so soft backdrops count as background
      if (Math.abs(d[k] - d[e]) + Math.abs(d[k + 1] - d[e + 1]) + Math.abs(d[k + 2] - d[e + 2]) > 90) n++;
      if (!(x % 2) && !(y % 2)) pic.push(Math.round((d[k] + d[k + 1] + d[k + 2]) / 3));
    }
    return { ink: n / (192 * 108), pic };
  }, png.toString("base64"));
  return { t, ink, pic, ...(await page.evaluate(() => probe())) };
};

async function render() {
  const ffmpeg = findFfmpeg(), browser = await chromium.launch();
  fs.rmSync(framesDir, { recursive: true, force: true });
  fs.mkdirSync(framesDir, { recursive: true });
  try {
    const p = await openFilm(browser), dur = await p.evaluate(() => DUR);
    await p.close();
    // One pass at the MP4's 60 fps; every other frame also goes into the README's WebP.
    const every = MP4_FPS / README_FPS, height = Math.round((README_WIDTH * STAGE.height) / STAGE.width / 2) * 2;
    const jpgs = await inParallel(browser, Math.round(dur * MP4_FPS), async (page, i) => {
      if (!ffmpeg && i % every) return null;
      const img = await draw(page, i / MP4_FPS), file = path.join(framesDir, `f${String(i).padStart(5, "0")}.jpg`);
      fs.writeFileSync(file, img);
      return file;
    });
    const stills = jpgs.filter((_, i) => i % every === 0);
    const encoder = await browser.newPage();
    const encode = async (files, quality) => {
      const out = [];
      for (const f of files) out.push(Buffer.from(await encoder.evaluate(async ([b64, w, h, q]) => {
        const bmp = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob(), { resizeWidth: w, resizeHeight: h, resizeQuality: "high" });
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        c.getContext("2d", { alpha: false }).drawImage(bmp, 0, 0);
        return c.toDataURL("image/webp", q).split(",")[1];
      }, [fs.readFileSync(f).toString("base64"), README_WIDTH, height, quality]), "base64"));
      return out;
    };
    const outDir = path.resolve(repoRoot, cfg.outDir ?? "docs/readme"), webp = path.join(outDir, "demo.webp");
    fs.mkdirSync(outDir, { recursive: true });
    for (const [q, fps] of [[0.74, README_FPS], [0.6, README_FPS], [0.6, README_FPS / 2]]) {
      fs.writeFileSync(webp, animatedWebp(await encode(stills.filter((_, i) => i % (README_FPS / fps) === 0), q), { width: README_WIDTH, height, fps }));
      Object.assign(result, { webpMB: Number((fs.statSync(webp).size / 1e6).toFixed(1)), webpFps: fps });
      if (result.webpMB <= MAX_MB) break;
    }
    if (result.webpMB > MAX_MB) result.warnings.push(`demo.webp is ${result.webpMB} MB. Full-frame motion is the usual cause: blur or dim what moves behind the text, or shorten the film.`);
    result.files.push(rel(webp));
    const avif = path.join(outDir, "demo.avif");
    if (writeAvif(ffmpeg, path.join(framesDir, "f%05d.jpg"), height, avif)) {
      result.avifMB = Number((fs.statSync(avif).size / 1e6).toFixed(1));
      result.files.unshift(rel(avif));
    } else result.warnings.push("No demo.avif, so the film will play slowly in Safari and on iPhones, where a long animated WebP slows down with every frame. Install an ffmpeg with an AV1 encoder (libsvtav1 or libaom-av1) and render again.");
    if (ffmpeg) {
      const mp4 = path.join(workDir, "demo.mp4");
      // A little noise keeps dark gradients from banding.
      execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-framerate", String(MP4_FPS), "-i", path.join(framesDir, "f%05d.jpg"), "-vf", "noise=c0s=2:c0f=t,scale=out_color_matrix=bt709:out_range=tv",
        "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", mp4]);
      result.demoMp4 = rel(mp4);
    } else result.warnings.push("ffmpeg not found, so there's no MP4. The README film doesn't need it.");
  } finally {
    await browser.close();
    fs.rmSync(framesDir, { recursive: true, force: true });
  }
}

// Safari takes longer to decode each frame of an animated WebP than the one before (35 ms at the start of a 14 s film,
// 570 ms at the end), so it played at a quarter of its speed.
// AVIF keeps up, as long as it's 8-bit with a whole frame every half second (10-bit or fewer whole frames stalled).
function writeAvif(ffmpeg, frames, height, file) {
  fs.rmSync(file, { force: true });
  if (!ffmpeg) return false;
  for (const encoder of [["libsvtav1", "-preset", "4"], ["libaom-av1", "-cpu-used", "5", "-row-mt", "1"]]) {
    try {
      execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-framerate", String(MP4_FPS), "-i", frames, "-vf", `fps=${README_FPS},scale=${README_WIDTH}:${height}:flags=lanczos:out_color_matrix=bt709:out_range=tv`,
        "-c:v", ...encoder, "-crf", "30", "-g", String(README_FPS / 2), "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", file], { stdio: "ignore" });
      return true;
    } catch {
      fs.rmSync(file, { force: true });
    }
  }
  return false;
}

// ---------------------------------------------------------------- run

function fail(msg) {
  console.error(`shipshape film: ${msg}`);
  process.exit(1);
}

if (mode === "cut") await cutParts();
else {
  if (!fs.existsSync(path.join(filmDir, "film.html"))) fail(`No ${rel(path.join(filmDir, "film.html"))}. Run cut first, then write it (see FILM.md).`);
  fs.copyFileSync(KIT, path.join(filmDir, "kit.js"));
  result.errors = new Set();
  await (mode === "sheet" ? sheet() : render());
  result.errors = [...result.errors];
  if (result.errors.length) result.warnings.unshift("film.html has errors: see \"errors\".");
}
if (result.privacy.length) result.warnings.push(`Possible personal data on screen (${result.privacy.length}): see "privacy". Swap in sample data or hide it before using these cutouts.`);
console.log(JSON.stringify(result, null, 2));

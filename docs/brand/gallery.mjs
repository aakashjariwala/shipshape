// Builds docs/gallery.jpg (the README image) and, with --social, docs/social-preview.jpg
// (1280x640, under GitHub's 1 MB limit). Reads each repo's docs/readme/hero.png from
// the folder that holds them (default ~/Code). Run: node docs/brand/gallery.mjs [--social] [--code=<folder>]
// Both images are public: pass --code a folder of heroes that show no personal handle or private app address.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readmeWindows } from "./readme-windows.mjs";
import { backdrop } from "../../skills/shipshape/scripts/look.mjs";
const { chromium } = await import(new URL("../../skills/shipshape/node_modules/playwright/index.mjs", import.meta.url));

const code = process.argv.find((a) => a.startsWith("--code="))?.slice(7) || path.join(os.homedir(), "Code");
const social = process.argv.includes("--social");
const out = new URL(social ? "../social-preview.jpg" : "../gallery.jpg", import.meta.url).pathname;
const png = (f) => `data:image/png;base64,${fs.readFileSync(f).toString("base64")}`;
const others = [
  ["money-hub", "Money Hub", 23, 94], ["wellness-hub", "Wellness Hub", 39, 95], ["life-hub", "Life Hub", 19, 92],
  ["microbakery", "Common Crumb", 46, 91], ["portfolio", "Portfolio", 24, 90],
];

const { window_, before, after } = readmeWindows(code);

const score = (label, n, good) => `<div style="display:flex;align-items:baseline;gap:14px;margin:0 4px 14px">
  <span style="font-size:24px;font-weight:600;color:${good ? "#e9ecf2" : "#a1a7b8"}">${label}</span>
  <span style="font-size:20px;color:#a1a7b8">repo score <b style="color:${good ? "#5bd6a0" : "#e9ecf2"};font-size:24px">${n}</b></span></div>`;

// The same backdrop Shipshape gives an app's hero: a deep shade of its color (Shipshape's green).
const stageBg = backdrop("#5BC79B").css;

const html = `<html><body style="margin:0"><div id="stage" style="width:1800px;${social ? "height:900px;overflow:hidden;" : ""}padding:${social ? "48px 64px 0" : "60px 64px 64px"};box-sizing:border-box;font-family:-apple-system,'SF Pro Display',Inter,sans-serif;color:#e9ecf2;background:${stageBg}">
  <div style="margin:0 4px ${social ? 30 : 40}px">
    <div style="font-size:60px;font-weight:700;letter-spacing:-.025em">Shipshape</div>
    <div style="font-size:27px;color:#b4bacb;margin-top:6px">Turns a plain README into one that shows the app. Screenshots use sample data, never real data.</div>
  </div>
  <div style="display:grid;grid-template-columns:1fr 64px 1.25fr;align-items:center">
    <div>${score("Before", 35, false)}<div style="opacity:.92">${window_("listening-hub", before, social ? 590 : 720)}</div></div>
    <div style="text-align:center;font-size:44px;color:#5bd6a0;padding-top:40px">→</div>
    <div>${score("After Shipshape", 90, true)}${window_("listening-hub", after, social ? 590 : 720)}</div>
  </div>
  ${social ? "" : `<div style="margin:52px 4px 18px;font-size:22px;color:#a1a7b8">Five more of my repos:</div>
  <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:22px">
  ${others.map(([r, n, s, a]) => `<div><img src="${png(`${code}/${r}/docs/readme/hero.png`)}" style="width:100%;aspect-ratio:1.55;object-fit:cover;object-position:top;border-radius:10px;display:block;box-shadow:0 14px 34px rgba(0,0,0,.45)">
    <div style="display:flex;justify-content:space-between;margin:12px 4px 0;font-size:19px"><span style="font-weight:600">${n}</span><span style="color:#a1a7b8">${s} → <b style="color:#5bd6a0">${a}</b></span></div></div>`).join("")}
  </div>`}
</div></body></html>`;

const b = await chromium.launch();
const p = await (await b.newContext({ deviceScaleFactor: social ? 1280 / 1800 : 2, viewport: { width: 1800, height: 1400 } })).newPage();
await p.setContent(html);
await p.waitForLoadState("load");
// A stage of 1367.4 px would end in a half-covered row: a pale line along the bottom edge.
await p.evaluate(() => { const s = document.querySelector("#stage"); s.style.height = Math.ceil(s.getBoundingClientRect().height) + "px"; });
await p.locator("#stage").screenshot({ path: out, type: "jpeg", quality: social ? 88 : 85 });
await b.close();
console.log(out);

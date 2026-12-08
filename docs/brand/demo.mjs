// Builds docs/demo.gif (for the README) and .shipshape/shipshape-demo.mp4 (for posts): a 20-second walkthrough
// of the Shipshape run on Listening Hub. The terminal lines, pages, images and scores are that run's real ones
// (its .shipshape/capture.json, docs/readme/ images and check.mjs results); the timing is compressed.
// Each frame is drawn at an exact time and screenshotted, so the output is the same on every build.
//
//   node docs/brand/demo.mjs [--code=<folder with the repos, default ~/Code>]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { readmeWindows } from "./readme-windows.mjs";
const { chromium } = await import(new URL("../../skills/shipshape/node_modules/playwright/index.mjs", import.meta.url));

const code = process.argv.find((a) => a.startsWith("--code="))?.slice(7) || path.join(os.homedir(), "Code");
const root = new URL("../../", import.meta.url).pathname;
const shots = path.join(code, "listening-hub/docs/readme");
const img = (f) => `data:image/png;base64,${fs.readFileSync(path.join(shots, f)).toString("base64")}`;
const { window_, before, after } = readmeWindows(code);

const FPS = 30;
const LENGTH = 20.5;
const W = 1280;
const H = 720;

// [time it starts, text, kind]. Kinds: cmd (typed), head, ok, dim, accent.
const lines = [
  [0.3, "/shipshape", "cmd"],
  [1.5, "Checking listening-hub", "head"],
  [2.0, "safety ✓  no secrets in the code or git history", "ok"],
  [2.5, "score 35/100 · no screenshots, setup steps only", "dim"],
  [3.9, "Plan", "head"],
  [4.3, "run    npx next dev -p 3077 · sample data, no keys", "dim"],
  [4.7, "pages  home · top 10 · heatmap", "dim"],
  [5.1, "demo   scroll through the week", "dim"],
  [5.6, "Run it?  yes", "accent"],
  [6.7, "Capturing", "head"],
  [7.3, "✓ home      desktop + phone", "ok"],
  [8.0, "✓ top 10    desktop + phone", "ok"],
  [8.7, "✓ heatmap   desktop", "ok"],
  [9.4, "✓ hero · social card · demo.gif", "ok"],
  [10.1, "privacy scan: 0 findings", "ok"],
  [11.2, "Writing the README", "head"],
  [11.7, "pitch · features · diagram · setup · env vars", "dim"],
  [14.5, "Scoring again", "head"],
  [15.0, "35 → 83 · best in class 88", "accent"],
  [15.6, "next: tests +4 · CI +3 · prerequisites +2", "dim"],
  [17.4, "Delivered on branch shipshape/readme", "head"],
  [17.9, "Push and open a PR?", "accent"],
];

// Right-hand scenes: [in, out]. Each fades and rises in, then fades out.
const scenes = { before: [0, 4.1], app: [4.1, 6.7], cards: [6.7, 11.1], after: [11.1, 14.5], score: [14.5, 99] };
const cards = [
  ["home.png", 7.3, { left: 0, top: 70, width: 470 }],
  ["top.png", 8.0, { left: 150, top: 200, width: 470 }],
  ["heatmap.png", 8.7, { left: 60, top: 330, width: 470 }],
  ["home-mobile.png", 9.4, { left: 470, top: 120, width: 150 }],
];
const areas = [
  ["First impression", 11, 20],
  ["Shows the work", 1, 20],
  ["Easy to run", 12, 18],
  ["Engineering", 7, 10],
  ["Depth", 4, 15],
];

const mono = "ui-monospace,'SF Mono',SFMono-Regular,Menlo,monospace";
const html = `<!doctype html><html><head><style>
* { box-sizing: border-box; }
body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; font-family: -apple-system,'SF Pro Display',Inter,sans-serif; color: #e9ecf2;
  background: radial-gradient(900px 500px at 5% -10%, rgba(124,92,255,.45), transparent 60%), radial-gradient(800px 520px at 105% 110%, rgba(0,200,180,.28), transparent 60%), #09090b; }
.term { position: absolute; left: 36px; top: 36px; width: 520px; height: 648px; background: rgba(13,13,17,.92); border: 1px solid rgba(255,255,255,.1); border-radius: 14px; overflow: hidden; box-shadow: 0 30px 70px rgba(0,0,0,.5); }
.bar { height: 38px; display: flex; align-items: center; gap: 8px; padding: 0 14px; border-bottom: 1px solid rgba(255,255,255,.08); color: #8d96a0; font-size: 12.5px; }
.dot { width: 11px; height: 11px; border-radius: 50%; }
.lines { padding: 16px 18px; font: 13.5px/1.62 ${mono}; }
.line { white-space: pre; opacity: 0; }
.cmd { color: #e9ecf2; } .cmd::before { content: "> "; color: #b69cff; }
.head { color: #e9ecf2; font-weight: 600; margin-top: 8px; } .head::before { content: "⏺ "; color: #b69cff; }
.ok { color: #5bd6a0; padding-left: 18px; } .dim { color: #9aa1b2; padding-left: 18px; } .accent { color: #c8b6ff; padding-left: 18px; }
.caret { display: inline-block; width: 8px; height: 16px; background: #c8b6ff; vertical-align: -3px; margin-left: 2px; }
.right { position: absolute; left: 596px; top: 36px; width: 648px; height: 648px; }
.scene { position: absolute; inset: 0; opacity: 0; }
.label { position: absolute; left: 4px; top: 0; font-size: 15px; color: #a1a7b8; }
.label b { color: #e9ecf2; font-weight: 600; }
.shot { position: absolute; border-radius: 10px; box-shadow: 0 20px 50px rgba(0,0,0,.5); opacity: 0; }
.clip { position: absolute; left: 0; right: 0; top: 34px; bottom: 0; overflow: hidden; border-radius: 14px; }
.win { position: absolute; left: 0; top: 0; width: 900px; transform-origin: top left; transform: scale(.72); }
.card { position: absolute; left: 0; right: 0; top: 110px; background: rgba(13,13,17,.92); border: 1px solid rgba(255,255,255,.1); border-radius: 14px; padding: 30px 34px; box-shadow: 0 30px 70px rgba(0,0,0,.5); }
.big { font-size: 76px; font-weight: 700; letter-spacing: -.03em; line-height: 1; }
.row { display: grid; grid-template-columns: 150px 1fr 40px; align-items: center; gap: 14px; margin: 15px 0; font-size: 15px; }
.track { position: relative; height: 10px; border-radius: 6px; background: rgba(255,255,255,.07); }
.fill { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 6px; }
.ghost { background: rgba(255,255,255,.18); } .now { background: linear-gradient(90deg,#7c5cff,#2fd3b2); }
.val { text-align: right; color: #e9ecf2; font-variant-numeric: tabular-nums; }
.small { font-size: 14px; color: #a1a7b8; line-height: 1.6; }
</style></head><body>
<div class="term"><div class="bar"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span><span class="dot" style="background:#28c840"></span><span style="margin-left:10px">claude · ~/Code/listening-hub</span></div>
  <div class="lines">${lines.map(([, t, k], i) => `<div class="line ${k}" id="l${i}" data-text="${t}"></div>`).join("")}</div></div>
<div class="right">
  <div class="scene" id="s-before"><div class="label"><b>Before</b> · repo score 35</div><div class="clip"><div class="win">${window_("listening-hub", before, 840)}</div></div></div>
  <div class="scene" id="s-app"><div class="label"><b>Running it</b> · sample data, no keys</div><img src="${img("home.png")}" style="position:absolute;left:0;top:44px;width:648px;border-radius:10px;box-shadow:0 20px 50px rgba(0,0,0,.5)"></div>
  <div class="scene" id="s-cards"><div class="label"><b>Captured</b> · docs/readme/</div>
    ${cards.map(([f, , pos], i) => `<img class="shot" id="c${i}" src="${img(f)}" style="left:${pos.left}px;top:${pos.top}px;width:${pos.width}px">`).join("")}</div>
  <div class="scene" id="s-after"><div class="label"><b>After</b> · the new README</div><div class="clip"><div class="win" id="afterwin">${window_("listening-hub", after, 1000)}</div></div></div>
  <div class="scene" id="s-score"><div class="card">
    <div class="small">Repo score</div>
    <div style="display:flex;align-items:baseline;gap:18px;margin:6px 0 18px"><span class="big" id="num">35</span><span style="font-size:22px;color:#a1a7b8">/ 100</span><span style="font-size:18px;color:#a1a7b8;margin-left:auto">was 35</span></div>
    ${areas.map(([n], i) => `<div class="row"><span>${n}</span><div class="track"><div class="fill ghost" id="g${i}"></div><div class="fill now" id="b${i}"></div></div><span class="val" id="v${i}"></span></div>`).join("")}
    <div class="small" style="margin-top:22px">Best in class (Documenso) <b style="color:#e9ecf2">88</b> · strong personal projects <b style="color:#e9ecf2">67</b></div>
    <div class="small">Worth the most next: tests <b style="color:#5bd6a0">+4</b> · CI <b style="color:#5bd6a0">+3</b> · prerequisites <b style="color:#5bd6a0">+2</b></div>
  </div></div>
</div>
<script>
const lines = ${JSON.stringify(lines)}, scenes = ${JSON.stringify(scenes)}, cards = ${JSON.stringify(cards)}, areas = ${JSON.stringify(areas)};
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => 1 - Math.pow(1 - clamp(x), 3);
window.render = (t) => {
  // The terminal: lines appear at their time; the command is typed, and a caret blinks after the last line.
  let last = -1;
  lines.forEach(([at, text, kind], i) => {
    const el = document.getElementById("l" + i);
    if (t < at) return void (el.style.opacity = 0);
    last = i;
    el.style.opacity = ease((t - at) / 0.25);
    el.textContent = kind === "cmd" ? text.slice(0, Math.floor((t - at) * 14)) : text;
  });
  document.querySelectorAll(".caret").forEach((c) => c.remove());
  if (last >= 0 && Math.floor(t * 2) % 2 === 0) document.getElementById("l" + last).insertAdjacentHTML("beforeend", '<span class="caret"></span>');
  // Scenes on the right.
  for (const [id, [a, b]] of Object.entries(scenes)) {
    const s = document.getElementById("s-" + id);
    const o = Math.min(ease((t - a) / 0.45), 1 - ease((t - b + 0.35) / 0.35));
    s.style.opacity = o;
    s.style.transform = "translateY(" + (1 - ease((t - a) / 0.45)) * 18 + "px)";
  }
  cards.forEach(([, at], i) => {
    const c = document.getElementById("c" + i), k = ease((t - at) / 0.5);
    c.style.opacity = k;
    c.style.transform = "translateY(" + (1 - k) * 40 + "px) scale(" + (0.95 + 0.05 * k) + ")";
  });
  // The new README scrolls down to its hero.
  document.getElementById("afterwin").style.transform = "scale(.72) translateY(" + -ease((t - 12.0) / 1.8) * 120 + "px)";
  // Score: count up and grow each area from its old value.
  const k = ease((t - 15.0) / 1.4);
  document.getElementById("num").textContent = Math.round(35 + (83 - 35) * k);
  areas.forEach(([, from, to], i) => {
    document.getElementById("g" + i).style.width = (from / 20) * 100 + "%";
    document.getElementById("b" + i).style.width = ((from + (to - from) * k) / 20) * 100 + "%";
    document.getElementById("v" + i).textContent = Math.round(from + (to - from) * k);
  });
};
window.render(0);
</script></body></html>`;

const frames = fs.mkdtempSync(path.join(os.tmpdir(), "shipshape-demo-"));
const b = await chromium.launch();
const p = await (await b.newContext({ deviceScaleFactor: 1.5, viewport: { width: W, height: H } })).newPage();
await p.setContent(html);
await p.waitForLoadState("load");
const total = Math.round(LENGTH * FPS);
for (let i = 0; i < total; i++) {
  await p.evaluate((t) => window.render(t), i / FPS);
  await p.screenshot({ path: path.join(frames, `f${String(i).padStart(4, "0")}.png`) });
}
await b.close();

const gif = path.join(root, "docs/demo.gif");
const mp4 = path.join(root, ".shipshape/shipshape-demo.mp4");
fs.mkdirSync(path.dirname(mp4), { recursive: true });
const ff = (...a) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(frames, "f%04d.png"), ...a]);
ff("-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", mp4);
ff("-vf", "fps=15,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=3", gif);
fs.rmSync(frames, { recursive: true, force: true });
const mb = (f) => (fs.statSync(f).size / 1e6).toFixed(1);
console.log(`${gif} (${mb(gif)} MB)\n${mp4} (${mb(mp4)} MB)`);

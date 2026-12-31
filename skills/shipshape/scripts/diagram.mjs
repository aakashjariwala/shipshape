#!/usr/bin/env node
// Draws a Mermaid diagram as two SVG images, one for GitHub's light theme and one for dark, in the
// app's own color. A README shows them with <picture>, so there are no pan and zoom controls (GitHub
// adds those to every ```mermaid block) and the diagram looks the same everywhere.
//
//   node diagram.mjs <diagram.mmd> [--accent=#hex] [--out=docs/readme] [--name=architecture]
//
// --accent  the app's color; default: theme.accent from capture.mjs (.shipshape/look.json), else gray
// --out     where the SVGs go, relative to the current folder (default docs/readme)
// --name    file name stem (default: the .mmd file's name)
//
// Writes <name>-light.svg and <name>-dark.svg and prints the <picture> markup for the README. Also writes
// .shipshape/<name>-preview.png (both themes side by side, not for committing) so the layout can be checked
// by looking at one image: a tangled layout usually needs fewer crossing arrows or a subgraph.

// Mermaid here is @mermaid-js/tiny: the same version and output in one 2.6 MB file, without mindmap,
// architecture-beta and KaTeX. The full package is over 100 MB with its dependencies.

import { chromium } from "playwright";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { diagramTheme } from "./look.mjs";

const args = process.argv.slice(2);
const opt = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
const src = args.find((a) => !a.startsWith("--"));
if (!src || !fs.existsSync(src)) fail(`Usage: node diagram.mjs <diagram.mmd> [--accent=#hex] [--out=docs/readme]`);
const code = fs.readFileSync(src, "utf8").replace(/^```mermaid\s*\n|```\s*$/g, "");
const name = opt("name") ?? path.basename(src).replace(/\.(mmd|mermaid|md)$/i, "");
const outDir = path.resolve(opt("out") ?? "docs/readme");
let accent = opt("accent") ?? null;
if (!accent) {
  const look = path.resolve(".shipshape/look.json");
  if (fs.existsSync(look)) accent = JSON.parse(fs.readFileSync(look, "utf8")).accent ?? null;
}

let mermaidJs;
try {
  mermaidJs = createRequire(import.meta.url).resolve("@mermaid-js/tiny/dist/mermaid.tiny.js");
} catch {
  fail("Mermaid isn't installed in the skill folder. Run: node scripts/doctor.mjs . --fix");
}

fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
const out = {};
const svgs = {};
try {
  const page = await browser.newPage();
  await page.setContent("<!DOCTYPE html><html><body></body></html>");
  await page.addScriptTag({ path: mermaidJs });
  for (const mode of ["light", "dark"]) {
    const t = diagramTheme(accent, mode);
    const svg = await page.evaluate(async ({ code, t, mode }) => {
      const m = window.mermaid;
      m.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "base",
        themeVariables: t.themeVariables,
        htmlLabels: false, // plain SVG text: renders inside <img>, where HTML labels may not
        flowchart: { htmlLabels: false, curve: "basis", padding: 14, nodeSpacing: 34, rankSpacing: 46, useMaxWidth: false, diagramPadding: 10 },
        sequence: { useMaxWidth: false },
      });
      const { svg } = await m.render(`d${mode}`, code);
      // Rounded boxes and softer arrow labels.
      const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
      const root = doc.documentElement;
      for (const r of root.querySelectorAll(".node rect, .cluster rect")) { r.setAttribute("rx", "8"); r.setAttribute("ry", "8"); }
      for (const r of root.querySelectorAll(".edgeLabel rect, .labelBkg")) { r.setAttribute("rx", "4"); r.setAttribute("ry", "4"); }
      const style = doc.createElementNS("http://www.w3.org/2000/svg", "style");
      // Arrow labels get a halo in the page color, so the line doesn't run through the text.
      style.textContent = `.edgeLabel text,.edgeLabel tspan{fill:${t.themeVariables.textColor};fill-opacity:.72;font-size:14px;
          paint-order:stroke;stroke:${t.page};stroke-width:7px;stroke-linejoin:round}
        .edgeLabel rect,.labelBkg{fill:${t.page}!important;opacity:1}
        .flowchart-link{stroke-width:1.6px!important}
        .node text,.node tspan{font-weight:500}`;
      root.appendChild(style);
      root.setAttribute("style", "background:transparent;max-width:100%");
      return new XMLSerializer().serializeToString(root);
    }, { code, t, mode });
    if (!svg.includes("<svg")) throw new Error("Mermaid returned no SVG");
    svgs[mode] = { svg, page: t.page };
    const file = path.join(outDir, `${name}-${mode}.svg`);
    fs.writeFileSync(file, svg);
    out[mode] = path.relative(process.cwd(), file);
  }
  // The preview: both themes on their page colors, side by side, each in an <img> as GitHub shows it.
  const preview = await browser.newPage({ deviceScaleFactor: 2 });
  await preview.setContent(`<body style="margin:0"><div id="p" style="display:inline-flex">${["light", "dark"]
    .map((m) => `<div style="background:${svgs[m].page};padding:24px"><img style="display:block" src="data:image/svg+xml;base64,${Buffer.from(svgs[m].svg).toString("base64")}"></div>`)
    .join("")}</div></body>`, { waitUntil: "load" });
  const previewFile = path.resolve(".shipshape", `${name}-preview.png`);
  fs.mkdirSync(path.dirname(previewFile), { recursive: true });
  await preview.locator("#p").screenshot({ path: previewFile });
  out.preview = path.relative(process.cwd(), previewFile);
} catch (e) {
  await browser.close();
  const why = String(e.message ?? e).split("\n")[0];
  fail(`Mermaid couldn't draw ${src}: ${why}${/No diagram type detected/.test(why) ? "\nShipshape's smaller Mermaid build has no mindmap or architecture-beta diagrams. Use a flowchart." : ""}`);
}
await browser.close();

const picture = `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="${out.dark}">
  <img src="${out.light}" alt="DESCRIBE THE DIAGRAM">
</picture>`;
console.log(JSON.stringify({ accent, files: [out.light, out.dark], preview: out.preview, picture }, null, 2));

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

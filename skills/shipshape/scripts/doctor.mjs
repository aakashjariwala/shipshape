#!/usr/bin/env node
// Preflight: is everything Shipshape needs installed, and is the repo ready?
//
//   node doctor.mjs [repoDir] [--fix] [--json]
//
// --fix installs what can be installed inside the skill folder (the Playwright, Mermaid and OCR
// packages, and Chromium). It never installs system tools (ffmpeg, gh) or touches the repo; it prints how to.
// Exit code 0 when everything required is there, 1 otherwise.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const fix = args.includes("--fix");
const asJson = args.includes("--json");
const repo = path.resolve(args.find((a) => !a.startsWith("--")) ?? ".");
const q = (p) => JSON.stringify(p);

const run = (cmd, argv, opts = {}) => {
  try {
    return { ok: true, out: execFileSync(cmd, argv, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 15_000, ...opts }).trim() };
  } catch (e) {
    return { ok: false, out: `${e.stdout ?? ""}${e.stderr ?? ""}`.trim() || e.message };
  }
};
const installHint = (tool) =>
  ({
    darwin: `brew install ${tool}`,
    linux: tool === "gh" ? "see https://github.com/cli/cli#installation" : `sudo apt install ${tool}`,
    win32: tool === "gh" ? "winget install GitHub.cli" : "winget install Gyan.FFmpeg",
  })[process.platform] ?? `install ${tool}`;

const checks = [];
const fixed = [];
const add = (id, label, ok, { required = true, detail = "", fix: how = "" } = {}) =>
  checks.push({ id, label, ok: Boolean(ok), required, detail, fix: ok ? "" : how });

// ------------------------------------------------------------ Node
const major = Number(process.versions.node.split(".")[0]);
add("node", "Node 20+", major >= 20, { detail: process.versions.node, fix: "Install Node 20 or newer (https://nodejs.org)" });

// ------------------------------------------------------------ Playwright + Chromium
const requireFromSkill = createRequire(path.join(SKILL, "package.json"));
const playwrightPath = () => {
  try {
    return requireFromSkill.resolve("playwright");
  } catch {
    return null;
  }
};
const npmInstall = `npm install --prefix ${q(SKILL)}`;
// Headless runs use Chromium's headless shell, so the full browser (another ~380 MB) isn't needed.
const browserInstall = `npx --prefix ${q(SKILL)} playwright install --only-shell chromium`;

const mermaidPath = () => {
  try {
    return requireFromSkill.resolve("@mermaid-js/tiny/dist/mermaid.tiny.js");
  } catch {
    return null;
  }
};
// Reads the text inside screenshots for the privacy scan (ocr.mjs).
const ocrPath = () => {
  try {
    requireFromSkill.resolve("@tesseract.js-data/eng/package.json");
    return requireFromSkill.resolve("tesseract.js");
  } catch {
    return null;
  }
};
// One npm install covers all three: an older install has Playwright but not Mermaid or the OCR package.
if ((!playwrightPath() || !mermaidPath() || !ocrPath()) && fix) {
  const r = run("npm", ["install", "--prefix", SKILL, "--no-audit", "--no-fund"], { timeout: 300_000, shell: process.platform === "win32" });
  fixed.push({ id: "playwright", ok: r.ok, ran: npmInstall, detail: r.ok ? "" : r.out.slice(-500) });
}
const pwPath = playwrightPath();
add("playwright", "Playwright package installed", pwPath, { detail: pwPath ? "" : "not in the skill folder yet", fix: npmInstall });
add("mermaid", "Mermaid installed (draws architecture diagrams)", mermaidPath(), {
  required: false,
  detail: mermaidPath() ? "" : "diagrams fall back to a ```mermaid block",
  fix: npmInstall,
});

add("ocr", "OCR package installed (reads text inside screenshots for the privacy scan)", ocrPath(), {
  required: false,
  detail: ocrPath() ? "" : "text inside images goes unchecked: charts, photos, and stills from desktop apps",
  fix: npmInstall,
});

async function launchChromium() {
  try {
    const mod = await import(pathToFileURL(pwPath).href);
    const chromium = mod.chromium ?? mod.default?.chromium;
    const browser = await chromium.launch({ timeout: 30_000 });
    const version = browser.version();
    await browser.close();
    return { ok: true, detail: `Chromium ${version}` };
  } catch (e) {
    return { ok: false, detail: String(e.message ?? e).split("\n")[0] };
  }
}
if (pwPath) {
  let launch = await launchChromium();
  if (!launch.ok && fix) {
    const r = run("npx", ["--prefix", SKILL, "playwright", "install", "--only-shell", "chromium"], { timeout: 600_000, shell: process.platform === "win32" });
    fixed.push({ id: "chromium", ok: r.ok, ran: browserInstall, detail: r.ok ? "" : r.out.slice(-500) });
    launch = await launchChromium();
  }
  add("chromium", "Chromium launches", launch.ok, { detail: launch.detail, fix: browserInstall });
} else {
  add("chromium", "Chromium launches", false, { detail: "needs Playwright first", fix: `${npmInstall} && ${browserInstall}` });
}

// ------------------------------------------------------------ ffmpeg (optional: GIF + MP4)
const ffmpeg = ["ffmpeg", "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"].map((c) => ({ c, r: run(c, ["-version"]) })).find((x) => x.r.ok);
add("ffmpeg", "ffmpeg (for the demo GIF and MP4)", ffmpeg, {
  required: false,
  detail: ffmpeg ? ffmpeg.r.out.split("\n")[0].replace(/ Copyright.*/, "") : "screenshots still work; no GIF or MP4 without it",
  fix: installHint("ffmpeg"),
});

// ------------------------------------------------------------ git + the repo
const git = run("git", ["--version"]);
add("git", "git", git.ok, { detail: git.ok ? git.out : "", fix: installHint("git") });
const inRepo = git.ok && run("git", ["-C", repo, "rev-parse", "--is-inside-work-tree"]).out === "true";
add("repo", "Inside a git repo", inRepo, { detail: repo, fix: "Run Shipshape from the repo's folder (or pass its path); `git init` first if it has no history" });
if (inRepo) {
  const branch = run("git", ["-C", repo, "branch", "--show-current"]).out || "(detached HEAD)";
  // Shipshape's own .shipshape/ folder doesn't count.
  const dirty = run("git", ["-C", repo, "status", "--porcelain", "--", ".", ":!.shipshape"]).out.split("\n").filter(Boolean);
  add("clean", "No uncommitted changes", dirty.length === 0, {
    required: false,
    detail: dirty.length ? `${dirty.length} changed file(s) on ${branch}` : `on ${branch}`,
    fix: "Commit or stash them first: Shipshape works on a new branch and shouldn't mix in your changes",
  });
}

// ------------------------------------------------------------ gh (optional: GitHub metadata)
const ghv = run("gh", ["--version"]);
const ghAuth = ghv.ok ? run("gh", ["auth", "status"]) : { ok: false };
add("gh", "GitHub CLI signed in (for the GitHub part of the score)", ghv.ok && ghAuth.ok, {
  required: false,
  detail: !ghv.ok ? "not installed: description, topics and homepage go unchecked" : ghAuth.ok ? ghv.out.split("\n")[0] : "installed but not signed in",
  fix: ghv.ok ? "gh auth login" : installHint("gh"),
});

// ------------------------------------------------------------ output
const ok = checks.every((c) => c.ok || !c.required);
if (asJson) {
  console.log(JSON.stringify({ ok, skill: SKILL, checks, fixed }, null, 2));
} else {
  for (const f of fixed) console.log(`${f.ok ? "installed" : "install failed"}: ${f.ran}${f.detail ? `\n  ${f.detail}` : ""}`);
  for (const c of checks) {
    const mark = c.ok ? "ok  " : c.required ? "FAIL" : "warn";
    console.log(`${mark}  ${c.label}${c.detail ? ` (${c.detail})` : ""}`);
    if (c.fix) console.log(`      fix: ${c.fix}`);
  }
  console.log(ok ? "\nReady." : `\nNot ready.${fix ? "" : " Run again with --fix to install the Playwright parts."}`);
}
process.exit(ok ? 0 : 1);

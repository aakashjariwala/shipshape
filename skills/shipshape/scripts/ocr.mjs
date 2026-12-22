#!/usr/bin/env node
// Reads the text inside images, so the privacy scan also covers what the page's own text doesn't hold:
// numbers drawn in charts, text in photos and uploads, and stills that never came from a browser
// (desktop apps, games, pipeline output). capture.mjs and film.mjs run it on every screenshot and cutout.
//
//   node ocr.mjs <image or folder>… [--config .shipshape/capture.json]
//
// On its own it scans images made some other way (a render script, screenshots the user sent) and prints
// { scanned, privacy }. --config reads privacy.allow from the capture config. Exit code 1 on a finding.
//
// Animated images (a README's demo.webp or a GIF) are read one frame a second, up to 15 frames. A GIF, or
// a WebP from another tool, needs ffmpeg for that. Everything runs on this machine (Tesseract compiled to WebAssembly, English data from node_modules).
// Like the text scan it's a safety net, not proof: small, stylized or low-contrast text can be misread.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { findFfmpeg } from "./app.mjs";
import { scanText } from "./privacy.mjs";
import { webpStills } from "./webp.mjs";

const requireFromSkill = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "package.json"));
const IMAGE = /\.(png|jpe?g|webp|bmp|gif|avif)$/i;
const FRAMES_MAX = 15;
export const OCR_MISSING = "The images weren't read for personal data: the OCR package isn't installed. Run doctor.mjs --fix, then capture again.";

/** Where the OCR package and its English data are, or null when they aren't installed. */
export function ocrPaths() {
  try {
    return { lib: requireFromSkill.resolve("tesseract.js"), lang: path.join(path.dirname(requireFromSkill.resolve("@tesseract.js-data/eng/package.json")), "4.0.0_best_int") };
  } catch {
    return null;
  }
}

/**
 * Whether a file holds more than one frame. Tesseract can't decode those, and an animated WebP crashes
 * its worker instead of failing, so they're split into stills first. A WebP says so in its VP8X header.
 */
export function isAnimated(file) {
  if (/\.(gif|avif)$/i.test(file)) return true;
  if (!/\.webp$/i.test(file)) return false;
  const head = Buffer.alloc(21);
  const fd = fs.openSync(file, "r");
  try {
    fs.readSync(fd, head, 0, 21, 0);
  } finally {
    fs.closeSync(fd);
  }
  return head.toString("latin1", 12, 16) === "VP8X" && (head[20] & 0x02) !== 0;
}

/**
 * Splits animated images into stills, one a second (up to 15), in a temporary folder. Returns the
 * files to read, where each still came from (`from`: "demo.webp at 3s"), what couldn't be read, and
 * a cleanup function. An AVIF next to a WebP or GIF of the same name is the same film, so it's skipped.
 */
export function stills(files) {
  const read = [], from = new Map(), unread = [];
  let tmp = null;
  const ffmpeg = files.some(isAnimated) ? findFfmpeg() : null;
  for (const file of files) {
    if (!isAnimated(file)) {
      read.push(file);
      continue;
    }
    const stem = file.replace(/\.[^.]+$/, "");
    if (/\.avif$/i.test(file) && files.some((f) => f !== file && /\.(webp|gif)$/i.test(f) && f.replace(/\.[^.]+$/, "") === stem)) continue;
    tmp ??= fs.mkdtempSync(path.join(os.tmpdir(), "shipshape-ocr-"));
    const prefix = path.join(tmp, `${read.length}-${path.basename(stem)}-`);
    // Films made by film.mjs are split here: many ffmpeg versions, Ubuntu's included, can't decode an animated WebP.
    let own = null;
    try {
      own = /\.webp$/i.test(file) ? webpStills(fs.readFileSync(file), FRAMES_MAX) : null;
    } catch {}
    own?.forEach((still, i) => fs.writeFileSync(`${prefix}${String(i + 1).padStart(2, "0")}.webp`, still));
    if (!own && ffmpeg) try {
      execFileSync(ffmpeg, ["-v", "error", "-i", file, "-vf", "fps=1", "-frames:v", String(FRAMES_MAX), `${prefix}%02d.png`], { stdio: "ignore" });
    } catch {}
    const frames = fs.readdirSync(tmp).map((f) => path.join(tmp, f)).filter((f) => f.startsWith(prefix)).sort();
    if (!frames.length) unread.push(file);
    frames.forEach((f, i) => {
      read.push(f);
      from.set(f, { file, at: i });
    });
  }
  return { read, from, unread, cleanup: () => tmp && fs.rmSync(tmp, { recursive: true, force: true }) };
}

/**
 * The text in each image: [{ file, text }], or null when the OCR package isn't installed.
 * A few workers share the files, since a tall 2x screenshot takes a couple of seconds.
 */
export async function readImages(files, { workers = Math.max(1, Math.min(4, os.availableParallelism() - 1, files.length)) } = {}) {
  const paths = ocrPaths();
  if (!paths) return null;
  if (!files.length) return [];
  const mod = await import(pathToFileURL(paths.lib).href);
  const { createWorker } = mod.default ?? mod;
  const queue = [...files], out = [];
  await Promise.all(Array.from({ length: workers }, async () => {
    // cacheMethod "none": read the data from node_modules every time, and write nothing into the user's repo.
    const worker = await createWorker("eng", 1, { langPath: paths.lang, cacheMethod: "none", gzip: true });
    try {
      for (let file; (file = queue.shift()); ) {
        const text = await worker.recognize(file).then((r) => r.data.text, () => "");
        out.push({ file, text });
      }
    } finally {
      await worker.terminate();
    }
  }));
  return out.sort((a, b) => files.indexOf(a.file) - files.indexOf(b.file));
}

/**
 * Tidies OCR text for the pattern checks. OCR splits an address at the @, drops or spaces out the dot
 * before ".com", and reads the dots of a masked card ("Visa •••• 8731") as plus signs or quote marks,
 * which would hide exactly what the checks look for.
 */
const TLD = "com|org|net|edu|gov|io|dev|app|co|me|us|uk|ca";
const CARD_WORD = "visa|mastercard|amex|american express|discover|card|debit|credit|checking|savings|account|acct";
export function tidy(text) {
  return text
    // "pat @ mail.com" and "pat@ mail.com" are split addresses; "IG @handle" is a handle, so it's left alone.
    .replace(/(\S)[ \t]*@[ \t]+|(\S)@[ \t]*/g, (_, a, b) => `${a ?? b}@`)
    .replace(new RegExp(`(@[A-Za-z0-9-]+)[ \\t]*[. ][ \\t]*(${TLD})\\b`, "gi"), "$1.$2")
    .replace(/[•·●∙*]{2,}[ \t]*(?=\d{4}\b)/g, "•• ")
    .replace(new RegExp(`\\b(${CARD_WORD})\\b[ \\t]*[^\\w\\s]{2,}[ \\t]*(?=\\d{4}\\b)`, "gi"), "$1 •• ");
}

/**
 * Personal data in the text inside images. `known` is what the page-text scan already reported, so the
 * same thing isn't listed twice. Returns { privacy: [{ where, kind, match }], warning }.
 */
export async function scanImages(files, { allow = [], known = [], label = (f) => path.basename(f) } = {}) {
  if (!ocrPaths()) return { privacy: [], warning: OCR_MISSING };
  const split = stills(files);
  try {
    const read = await readImages(split.read);
    const privacy = [];
    for (const { file, text } of read) {
      const still = split.from.get(file);
      const where = still ? `${label(still.file)} at ${still.at}s` : label(file);
      for (const f of scanText(tidy(text), allow)) {
        if ([...known, ...privacy].some((x) => x.kind === f.kind && x.match === f.match)) continue;
        privacy.push({ where: `${where} (text in the image)`, ...f });
      }
    }
    const warning = split.unread.length
      ? `These animated images weren't read for personal data (${findFfmpeg() ? "ffmpeg couldn't split them" : "they need ffmpeg"}): ${split.unread.map(label).join(", ")}. Look at them yourself.`
      : null;
    return { privacy, warning };
  } finally {
    split.cleanup();
  }
}

/** Every image under the given files and folders. */
export function listImages(inputs) {
  const out = [];
  for (const p of inputs) {
    if (!fs.existsSync(p)) continue;
    if (fs.statSync(p).isDirectory()) out.push(...listImages(fs.readdirSync(p).sort().map((f) => path.join(p, f))));
    else if (IMAGE.test(p)) out.push(p);
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--config");
  const config = at >= 0 ? args[at + 1] : null;
  const inputs = args.filter((a, i) => !a.startsWith("--") && (at < 0 || i !== at + 1));
  if (!inputs.length) {
    console.error("usage: node ocr.mjs <image or folder>… [--config .shipshape/capture.json]");
    process.exit(2);
  }
  const allow = config && fs.existsSync(config) ? JSON.parse(fs.readFileSync(config, "utf8")).privacy?.allow ?? [] : [];
  const files = listImages(inputs);
  const { privacy, warning } = await scanImages(files, { allow, label: (f) => path.relative(process.cwd(), f) });
  console.log(JSON.stringify({ scanned: files.length, privacy, ...(warning && { warnings: [warning] }) }, null, 2));
  process.exit(privacy.length ? 1 : warning === OCR_MISSING ? 2 : 0);
}

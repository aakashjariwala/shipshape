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
// Everything runs on this machine (Tesseract compiled to WebAssembly, English data from node_modules).
// Like the text scan it's a safety net, not proof: small, stylized or low-contrast text can be misread.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { scanText } from "./privacy.mjs";

const requireFromSkill = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "package.json"));
const IMAGE = /\.(png|jpe?g|webp|bmp)$/i;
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
    .replace(/[ \t]*@[ \t]*/g, "@")
    .replace(new RegExp(`(@[A-Za-z0-9-]+)[ \\t]*[. ][ \\t]*(${TLD})\\b`, "gi"), "$1.$2")
    .replace(/[•·●∙*]{2,}[ \t]*(?=\d{4}\b)/g, "•• ")
    .replace(new RegExp(`\\b(${CARD_WORD})\\b[ \\t]*[^\\w\\s]{2,}[ \\t]*(?=\\d{4}\\b)`, "gi"), "$1 •• ");
}

/**
 * Personal data in the text inside images. `known` is what the page-text scan already reported, so the
 * same thing isn't listed twice. Returns { privacy: [{ where, kind, match }], warning }.
 */
export async function scanImages(files, { allow = [], known = [], label = (f) => path.basename(f) } = {}) {
  const read = await readImages(files);
  if (!read) return { privacy: [], warning: OCR_MISSING };
  const privacy = [];
  for (const { file, text } of read) {
    for (const f of scanText(tidy(text), allow)) {
      if ([...known, ...privacy].some((x) => x.kind === f.kind && x.match === f.match)) continue;
      privacy.push({ where: `${label(file)} (text in the image)`, ...f });
    }
  }
  return { privacy, warning: null };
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
  process.exit(warning ? 2 : privacy.length ? 1 : 0);
}

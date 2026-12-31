#!/usr/bin/env node
// Runs by itself after `npm install` in the skill folder (postinstall in package.json) and deletes the
// parts of the OCR packages that ocr.mjs never loads. Nothing outside the skill's own node_modules.
//
//   node trim.mjs [skillDir]
//
// tesseract.js-core ships three engines (plain, SIMD, relaxed SIMD: one gets picked for the machine's CPU),
// each as .js + .wasm for Node and as one .wasm.js for browsers, then all of it again without the old
// recognizer (-lstm). In Node, tesseract.js 7 loads the ones without -lstm, whatever mode it's asked for
// (it passes getCore a boolean where that expects a mode), so those stay. The English data comes in two
// versions and ocr.mjs reads 4.0.0_best_int. After updating tesseract.js, run npm test on a clean install:
// ocr.test.mjs reads real images with what's left here.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Deletes the unused files and returns how many bytes that freed. */
export function trim(skillDir) {
  const modules = path.join(skillDir, "node_modules");
  let freed = 0;
  const remove = (file) => {
    const files = fs.statSync(file).isDirectory() ? fs.readdirSync(file, { recursive: true }).map((f) => path.join(file, f)) : [file];
    for (const f of files) if (fs.statSync(f).isFile()) freed += fs.statSync(f).size;
    fs.rmSync(file, { recursive: true, force: true });
  };

  const core = path.join(modules, "tesseract.js-core");
  const names = fs.existsSync(core) ? fs.readdirSync(core) : [];
  // Only when the engines that stay are really there: if they were renamed, the layout changed.
  if (["", "-simd", "-relaxedsimd"].every((v) => names.includes(`tesseract-core${v}.js`) && names.includes(`tesseract-core${v}.wasm`)))
    for (const f of names) if (/^tesseract-core.*(-lstm\..*|\.wasm\.js)$/.test(f)) remove(path.join(core, f));

  const eng = path.join(modules, "@tesseract.js-data", "eng");
  if (fs.existsSync(path.join(eng, "4.0.0_best_int")) && fs.existsSync(path.join(eng, "4.0.0"))) remove(path.join(eng, "4.0.0"));
  return freed;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const skill = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
  try {
    const freed = trim(skill);
    if (freed) console.log(`Removed ${Math.round(freed / 1e6)} MB of OCR files Shipshape doesn't use.`);
  } catch (e) {
    console.warn(`Couldn't remove the unused OCR files (${e.message}). Everything still works, the install is just bigger.`);
  }
}

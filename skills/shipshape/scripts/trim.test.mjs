// npm test
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { trim } from "./trim.mjs";

const make = (files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trim-test-"));
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), "12345");
  }
  return dir;
};
const list = (dir) => fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort();
const core = "node_modules/tesseract.js-core/", eng = "node_modules/@tesseract.js-data/eng/";

test("removes the OCR engines and data that never load, and nothing else", () => {
  const engines = ["", "-simd", "-relaxedsimd"];
  const keep = [`${core}index.js`, `${core}package.json`, ...engines.flatMap((v) => [`${core}tesseract-core${v}.js`, `${core}tesseract-core${v}.wasm`]),
    `${eng}package.json`, `${eng}4.0.0_best_int/eng.traineddata.gz`, "node_modules/other/tesseract-core-lstm.wasm"];
  const drop = [...engines.flatMap((v) => [`${core}tesseract-core${v}.wasm.js`, `${core}tesseract-core${v}-lstm.js`, `${core}tesseract-core${v}-lstm.wasm`, `${core}tesseract-core${v}-lstm.wasm.js`]),
    `${eng}4.0.0/eng.traineddata.gz`];
  const dir = make([...keep, ...drop]);
  assert.equal(trim(dir), drop.length * 5);
  assert.deepEqual(list(dir), keep.map((f) => path.normalize(f)).sort());
  assert.equal(trim(dir), 0, "a second run has nothing to do");
});

test("leaves packages alone when they aren't laid out as expected", () => {
  const files = [`${core}tesseract-core-lstm.js`, `${core}tesseract-core-lstm.wasm`, `${eng}4.0.0/eng.traineddata.gz`].sort();
  const dir = make(files);
  assert.equal(trim(dir), 0);
  assert.deepEqual(list(dir), files.map((f) => path.normalize(f)));
  assert.equal(trim(make(["package.json"])), 0, "no node_modules at all");
});

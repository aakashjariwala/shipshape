// npm test
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { listImages, scanImages, tidy } from "./ocr.mjs";
import { scanText } from "./privacy.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
// Both drawn by a script, with made-up values. ocr-sample.png has its text on a <canvas>, where the
// page-text scan sees nothing: an email, a masked card and a medication.
const sample = path.join(here, "fixtures", "ocr-sample.png"), clean = path.join(here, "fixtures", "ocr-clean.png");
const kinds = (text) => scanText(tidy(text)).map((f) => f.kind).sort();

test("tidy repairs what OCR breaks in emails and masked cards", () => {
  assert.deepEqual(kinds("Owner: casey. lin @ fastmail com"), ["email"]);
  assert.deepEqual(kinds("Visa «+++ 8731"), ["card ending"]);
  assert.deepEqual(kinds("Checking ++ 8731"), ["card ending"]);
  assert.deepEqual(kinds("Visa +++ 4242"), [], "a test card's ending still passes");
});

test("tidy doesn't invent findings", () => {
  assert.deepEqual(kinds("Totals ... 2026 and +++ 2024"), []);
  assert.deepEqual(kinds("Card: 4 items, 2024"), []);
  assert.deepEqual(kinds("Reach us @ the front desk. Come by"), []);
});

test("reads personal data drawn inside an image", async () => {
  const { privacy, warning } = await scanImages([sample, clean]);
  assert.equal(warning, null);
  assert.deepEqual(privacy.map((f) => f.kind).sort(), ["card ending", "email", "health term"]);
  assert.ok(privacy.every((f) => f.where === "ocr-sample.png (text in the image)"), "the clean image has no findings");
  assert.ok(!JSON.stringify(privacy).includes("pat@"), "findings are masked");
});

test("allow list and findings the text scan already made", async () => {
  const allowed = await scanImages([sample], { allow: ["/@notarealdomain-shipshape\\.com$/", "sertraline"] });
  assert.deepEqual(allowed.privacy.map((f) => f.kind), ["card ending"]);
  const known = [{ kind: "health term", match: "Sertraline" }];
  const rest = await scanImages([sample], { known, label: () => "home (desktop)" });
  assert.deepEqual(rest.privacy.map((f) => f.kind).sort(), ["card ending", "email"]);
  assert.equal(rest.privacy[0].where, "home (desktop) (text in the image)");
});

test("the command scans folders and exits 1 on a finding", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ocr-test-"));
  fs.copyFileSync(clean, path.join(dir, "a.png"));
  fs.writeFileSync(path.join(dir, "notes.txt"), "not an image");
  assert.deepEqual(listImages([dir]).map((f) => path.basename(f)), ["a.png"]);
  const run = (...args) => {
    try {
      return { code: 0, json: JSON.parse(execFileSync("node", [path.join(here, "ocr.mjs"), ...args], { encoding: "utf8" })) };
    } catch (e) {
      return { code: e.status, json: JSON.parse(e.stdout) };
    }
  };
  assert.deepEqual(run(dir), { code: 0, json: { scanned: 1, privacy: [] } });
  fs.copyFileSync(sample, path.join(dir, "b.png"));
  const bad = run(dir);
  assert.equal(bad.code, 1);
  assert.equal(bad.json.privacy.length, 3);
  // privacy.allow from a capture config
  const cfg = path.join(dir, "capture.json");
  fs.writeFileSync(cfg, JSON.stringify({ privacy: { allow: ["/@notarealdomain-shipshape\\.com$/", "sertraline", "/8731/"] } }));
  assert.equal(run(dir, "--config", cfg).code, 0);
});

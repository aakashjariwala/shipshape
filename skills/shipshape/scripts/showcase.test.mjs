import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const script = path.join(path.dirname(new URL(import.meta.url).pathname), "showcase.mjs");
const example = JSON.parse(fs.readFileSync(path.join(path.dirname(script), "..", "templates", "showcase.example.json"), "utf8"));

function makeRepo(showcase, raw = ["home-desktop", "home-mobile", "hike-desktop"], demo = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "showcase-"));
  const ss = path.join(dir, ".shipshape");
  fs.mkdirSync(path.join(ss, "raw"), { recursive: true });
  if (showcase !== undefined) fs.writeFileSync(path.join(ss, "showcase.json"), typeof showcase === "string" ? showcase : JSON.stringify(showcase));
  for (const r of raw) fs.writeFileSync(path.join(ss, "raw", `${r}.png`), "");
  if (demo) fs.writeFileSync(path.join(ss, "demo.mp4"), "");
  return dir;
}

function run(dir) {
  const r = spawnSync(process.execPath, [script, dir, "--json"], { encoding: "utf8" });
  return { code: r.status, ...JSON.parse(r.stdout) };
}

test("the example passes when its screens and demo exist", () => {
  const r = run(makeRepo(example));
  assert.equal(r.ok, true, r.errors.join("\n"));
  assert.equal(r.code, 0);
  assert.equal(r.slug, "trail-log");
});

test("missing file and bad JSON are reported", () => {
  assert.match(run(makeRepo(undefined)).errors[0], /No \.shipshape\/showcase\.json/);
  const bad = run(makeRepo("{ nope"));
  assert.equal(bad.code, 1);
  assert.match(bad.errors[0], /isn't valid JSON/);
});

test("required fields and their shapes", () => {
  const { title, why, ...rest } = example;
  const r = run(makeRepo({ ...rest, slug: "Trail Log", color: "green", facts: [["Only one", "pair"]] }));
  const all = r.errors.join("\n");
  for (const want of [/"slug"/, /"title"/, /"color"/, /"facts"/, /"why"/]) assert.match(all, want);
});

test("every named screen needs its raw capture", () => {
  const r = run(makeRepo(example, ["home-desktop"]));
  assert.ok(r.errors.some((e) => e.includes("hike-desktop.png")));
  assert.ok(r.errors.some((e) => e.includes("home-mobile.png")));
});

test("a demo needs demo.mp4", () => {
  const r = run(makeRepo(example, undefined, false));
  assert.ok(r.errors.some((e) => e.includes("demo.mp4")));
});

test("the text gets the privacy scan, but URLs don't", () => {
  const r = run(makeRepo({ ...example, why: ["Email me at jane.doe@gmail.com about it."], links: [{ label: "Live", href: "https://jane.example.com" }] }));
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /Possible personal data in why\[0\]: email/);
});

test("privacy.allow in capture.json applies", () => {
  const dir = makeRepo({ ...example, why: ["Email me at jane.doe@gmail.com about it."] });
  fs.writeFileSync(path.join(dir, ".shipshape", "capture.json"), JSON.stringify({ privacy: { allow: ["jane.doe@gmail.com"] } }));
  assert.equal(run(dir).ok, true);
});

#!/usr/bin/env node
// Checks a case study before it goes on a portfolio site: .shipshape/showcase.json (see
// templates/showcase.example.json for the format).
//
//   node showcase.mjs [repoDir] [--json]
//
// It checks the fields a case-study page needs, that every screen it names was captured raw
// (.shipshape/raw/<screen>-desktop.png or -mobile.png, from a capture with "keepRaw": true), that the
// demo exists, and runs the privacy scan over all of its text, since it ends up on a public page.
// Exit code 0 when it's ready, 1 otherwise.

import fs from "node:fs";
import path from "node:path";
import { scanText } from "./privacy.mjs";

const args = process.argv.slice(2);
const repo = path.resolve(args.find((a) => !a.startsWith("--")) ?? ".");
const asJson = args.includes("--json");
const file = path.join(repo, ".shipshape", "showcase.json");

const errors = [];
const warnings = [];
let data = null;
try {
  data = JSON.parse(fs.readFileSync(file, "utf8"));
} catch (e) {
  errors.push(fs.existsSync(file) ? `showcase.json isn't valid JSON: ${e.message}` : "No .shipshape/showcase.json yet.");
}

const str = (v) => typeof v === "string" && v.trim().length > 0;
const pairs = (v) => Array.isArray(v) && v.every((p) => Array.isArray(p) && p.length === 2 && p.every(str));
const need = (ok, msg) => ok || errors.push(msg);

if (data) {
  need(data.schema === 1, '"schema" must be 1.');
  need(str(data.slug) && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(data.slug), '"slug" must be lowercase words joined by hyphens, like "trail-log".');
  need(str(data.title), '"title" is missing.');
  need(/^#[0-9a-f]{6}$/i.test(data.color ?? ""), '"color" must be a hex color like "#3FA37A" (the app\'s own brand color).');
  need(str(data.summary), '"summary" is missing: one or two sentences for the project card.');
  need(str(data.intro), '"intro" is missing: the one sentence under the title.');
  need(pairs(data.facts) && data.facts.length >= 2 && data.facts.length <= 4, '"facts" must be 2–4 [label, value] pairs (status, when, team, my part).');
  need(Array.isArray(data.stack) && data.stack.length > 0 && data.stack.every(str), '"stack" must list the main technologies.');
  if (data.links !== undefined) need(Array.isArray(data.links) && data.links.every((l) => str(l?.label) && /^https:\/\//.test(l?.href ?? "")), '"links" must be { label, href } with https URLs.');
  if (data.repo !== undefined) need(/^https:\/\/github\.com\/[^/]+\/[^/]+$/.test(data.repo), '"repo" must be the repo\'s GitHub URL.');
  need(Array.isArray(data.why) && data.why.length > 0 && data.why.every(str), '"why" must be one or more paragraphs.');
  need(pairs(data.features) && data.features.length > 0, '"features" must be [name, what it does] pairs.');
  if (data.how !== undefined) {
    if (data.how.flow !== undefined) need(pairs(data.how.flow) && data.how.flow.length >= 2 && data.how.flow.length <= 5, '"how.flow" must be 2–5 [name, detail] boxes.');
    if (data.how.points !== undefined) need(pairs(data.how.points), '"how.points" must be [lead, sentence] pairs.');
  }
  if (data.problems !== undefined)
    need(Array.isArray(data.problems) && data.problems.every((p) => str(p?.title) && Array.isArray(p.body) && p.body.every(str)), '"problems" must be { title, body: [paragraphs] }.');

  if (str(data.summary) && data.summary.length > 240) warnings.push(`"summary" is ${data.summary.length} characters; cards read best under 240.`);
  if (str(data.intro) && data.intro.length > 200) warnings.push(`"intro" is ${data.intro.length} characters; keep it to one sentence.`);

  // Screens: raw captures, since the portfolio frames them in its own style.
  const raw = (screen, kind) => fs.existsSync(path.join(repo, ".shipshape", "raw", `${screen}-${kind}.png`));
  const screens = data.screens ?? {};
  if (!screens.hero) errors.push('"screens.hero" is missing: the first image on the page.');
  for (const [where, list, kind] of [
    ["screens.hero", screens.hero ? [screens.hero] : [], "desktop"],
    ["screens.shots", screens.shots ?? [], "desktop"],
    ["screens.phones", screens.phones ?? [], "mobile"],
  ]) {
    for (const s of list) {
      if (!str(s?.screen) || !str(s?.alt)) errors.push(`${where}: each screen needs "screen" and "alt".`);
      else if (!raw(s.screen, kind)) errors.push(`${where}: no .shipshape/raw/${s.screen}-${kind}.png. Capture with "keepRaw": true.`);
    }
  }
  if ((screens.phones ?? []).length > 3) errors.push('"screens.phones" can show at most 3 phones side by side.');
  if (data.demo !== undefined) {
    need(str(data.demo?.label), '"demo.label" must say what the demo shows.');
    need(fs.existsSync(path.join(repo, ".shipshape", "demo.mp4")), '"demo" needs .shipshape/demo.mp4 (capture.mjs makes it).');
  }

  // Everything here ends up on a public page, so it gets the same scan as the screenshots.
  let allow = [];
  try {
    allow = JSON.parse(fs.readFileSync(path.join(repo, ".shipshape", "capture.json"), "utf8")).privacy?.allow ?? [];
  } catch {}
  const texts = [];
  const walk = (v, at) => {
    if (typeof v === "string") texts.push([at, v]);
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${at}[${i}]`));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, at ? `${at}.${k}` : k);
  };
  walk(data, "");
  for (const [at, text] of texts) {
    if (/(^|\.)href$/.test(at) || at === "repo") continue; // URLs, not page text
    for (const f of scanText(text, allow)) errors.push(`Possible personal data in ${at}: ${f.kind} "${f.match}". Remove it, or add it to privacy.allow in capture.json if it's meant to be public.`);
  }
}

const ok = errors.length === 0;
if (asJson) console.log(JSON.stringify({ ok, file: path.relative(repo, file), slug: data?.slug ?? null, errors, warnings }, null, 2));
else {
  for (const e of errors) console.log(`✗ ${e}`);
  for (const w of warnings) console.log(`! ${w}`);
  console.log(ok ? `Ready: .shipshape/showcase.json (${data.slug}).` : `\nNot ready: ${errors.length} problem${errors.length === 1 ? "" : "s"}.`);
}
process.exit(ok ? 0 : 1);

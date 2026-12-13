// Feature shots: config mistakes, label layout and, with Playwright's Chromium, taking a crop from a real page.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { contrast, cropFeature, featureColors, featureHtml, featurePage, featureProblem, featureWarnings, layoutFeature, measureLabels, readCrop, sidesFor, spread } from "./features.mjs";
import { parseColor } from "./look.mjs";

const pages = [{ name: "home", path: "/", waitFor: "main", before: [{ click: "#tab" }] }, { name: "phone", path: "/p", desktop: false }];
const clear = { left: 0, right: 0, top: 0, bottom: 0 };

test("config mistakes are named, with the feature they're in", () => {
  const problem = (f) => featureProblem([{ name: "x", page: "home", focus: "main", ...f }], pages);
  assert.equal(problem({}), null);
  assert.equal(problem({ page: undefined, path: "/x" }), null);
  assert.match(problem({ name: "my feature" }), /file name/);
  assert.match(problem({ name: "home" }), /already called that/);
  assert.match(problem({ focus: undefined }), /"x".*focus/);
  assert.match(problem({ page: "nope" }), /no page called "nope"/);
  assert.match(problem({ page: undefined }), /"page".*"path"/);
  assert.match(problem({ labels: [{ at: "h1" }] }), /"at".*"text"/);
  assert.match(problem({ labels: [{ at: "h1", text: "a", side: "up" }] }), /not "up"/);
  assert.match(featureProblem({}, pages), /must be a list/);
});

test("a feature reuses its page's path and steps, adds its own, and follows a phone-only page", () => {
  const p = featurePage({ name: "x", page: "home", focus: "main", before: [{ click: "#more" }] }, pages);
  assert.equal(p.path, "/");
  assert.equal(p.waitFor, "main");
  assert.equal(p.name, "x");
  assert.deepEqual(p.before, [{ click: "#tab" }, { click: "#more" }]);
  assert.equal(p.phone, false);
  assert.equal(featurePage({ name: "y", page: "phone", focus: "main" }, pages).phone, true);
  assert.equal(featurePage({ name: "y", page: "phone", phone: false, focus: "main" }, pages).phone, false);
});

test("labels take the side whose line crosses nothing, unless told otherwise", () => {
  const tall = { w: 300, h: 300 }, redo = [{ x: 180, y: 260, w: 60, h: 30 }];
  assert.deepEqual(sidesFor(tall, redo, [{ ...clear, right: 8, left: 20, top: 30 }]), ["bottom"]);
  assert.deepEqual(sidesFor(tall, redo, [clear]), ["right"]);
  assert.deepEqual(sidesFor(tall, redo, [clear], ["left"]), ["left"]);
  assert.deepEqual(sidesFor({ w: 900, h: 300 }, [{ x: 100, y: 10, w: 60, h: 30 }], [clear]), ["top"]);
});

test("spread keeps labels apart and inside", () => {
  const at = spread([50, 55, 60], [40, 40, 40], 10, 0, 200);
  for (const [a, b] of [[0, 1], [1, 2]]) assert.ok(at[b] >= at[a] + 50, `${at}`);
  assert.ok(at[0] >= 0 && at[2] + 40 <= 200);
  assert.ok(spread([195], [40], 10, 0, 200)[0] <= 160);
});

test("the layout keeps every label off the crop and off the other labels, inside the panel", () => {
  const shot = { w: 360, h: 300, targets: [{ x: 10, y: 10, w: 340, h: 40 }, { x: 10, y: 60, w: 340, h: 40 }, { x: 10, y: 250, w: 100, h: 40 }, { x: 150, y: 250, w: 60, h: 40 }] };
  const sizes = [{ w: 240, h: 68 }, { w: 200, h: 68 }, { w: 180, h: 34 }, { w: 260, h: 34 }];
  const l = layoutFeature(shot, sizes, ["right", "right", "left", "bottom"]);
  const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
  l.labels.forEach((a, i) => {
    assert.ok(apart(a, l.crop), `label ${i} covers the crop`);
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= l.width && a.y + a.h <= l.height, `label ${i} leaves the panel`);
    l.labels.slice(i + 1).forEach((b) => assert.ok(apart(a, b), `labels overlap`));
    const [x, y] = a.line.at(-1), r = l.rings[i];
    assert.ok(x >= r.x - 1 && x <= r.x + r.w + 1 && y >= r.y - 1 && y <= r.y + r.h + 1, `line ${i} misses its target`);
  });
});

test("a layout without labels fills the panel", () => {
  const l = layoutFeature({ w: 912, h: 300, targets: [] }, [], []);
  assert.equal(l.crop.w, 912);
  assert.equal(l.height, 388);
});

test("warnings: small text, an empty panel, too many or long labels, and a line over the app", () => {
  const of = (w, h, f = {}, ink = []) => {
    const shot = { w, h, targets: (f.labels ?? []).map(() => ({ x: 0, y: 0, w: 10, h: 10 })) }, sides = shot.targets.map(() => "left");
    return featureWarnings({ name: "x", ...f }, layoutFeature(shot, shot.targets.map(() => ({ w: 90, h: 30 })), sides), shot, ink).join("\n");
  };
  assert.equal(of(600, 400), "");
  assert.match(of(1440, 500), /hard to read/);
  assert.match(of(360, 900), /mostly empty/);
  assert.match(of(600, 400, { labels: Array(5).fill({ at: "a", text: "b" }) }, Array(5).fill(clear)), /5 labels/);
  assert.match(of(600, 400, { labels: [{ at: "a", text: "b" }] }, [{ ...clear, left: 9 }]), /runs over/);
  assert.match(of(600, 400, { labels: [{ at: "a", text: "a label that goes on for far too many words" }] }, [clear]), /2 to 5 words/);
});

test("labels and lines stay visible on the panel, whatever the app's colors are", () => {
  for (const [panel, text, accent] of [["#ffffff", "#eeeeee", "#ffe600"], ["#0b0b0d", "#222222", "#1a1a5e"], ["#777777", "#777777", null]]) {
    const c = featureColors(panel, text, accent);
    assert.ok(contrast(parseColor(c.text), parseColor(panel)) > 4, `${panel}: text ${c.text}`);
    assert.ok(contrast(parseColor(c.line), parseColor(panel)) >= 3, `${panel}: line ${c.line}`);
  }
  assert.equal(featureColors("#ffffff", "#111111", "#0d6efd").line, "#0d6efd");
});

// ---------------------------------------------------------------- on a real page

const PAGE = `<body style="margin:0;background:#101014;color:#fff;font:16px sans-serif;height:2000px">
  <div id="card" style="margin:700px 0 0 40px;width:300px;height:200px;background:#202028;border-radius:20px">
    <p id="words" style="margin:0;padding-top:20px"><b>Short</b> words</p>
    <button id="go" style="background:#f55;border:0;margin-top:40px">Go</button></div>
  <div id="bar" style="position:fixed;left:0;right:0;bottom:0;height:400px;background:#0f0"></div>`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "features-test-")), file = path.join(dir, "card.png");
let browser, page;
before(async () => {
  browser = await import("playwright").then((p) => p.chromium.launch()).catch(() => null);
  page = await browser?.newPage({ viewport: { width: 400, height: 800 }, deviceScaleFactor: 2 });
});
after(async () => {
  await browser?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a crop: exact size, no fixed bar over it, the page's color around it, targets measured", async (t) => {
  if (!browser) return t.skip("no Chromium");
  await page.setContent(PAGE);
  const f = { name: "card", focus: "#card", labels: [{ at: "#words", text: "Words" }, { at: "#go", text: "Go" }] };
  const shot = await cropFeature(page, f, file, 2);
  assert.deepEqual([shot.w, shot.h], [300, 200]);
  assert.deepEqual(shot.radii, [20, 20, 20, 20]);
  const [words, go] = shot.targets;
  assert.ok(words.w < 150, `a text target is as wide as its words, not its block (${words.w})`);
  assert.equal(words.control, false);
  assert.equal(go.control, true);
  const src = `data:image/png;base64,${fs.readFileSync(file).toString("base64")}`;
  const { color, ink } = await readCrop(page, src, shot);
  assert.equal(color, "#101014"); // the page behind the card, not the green bar
  assert.ok(ink[1].right <= 1, `nothing right of the button (${ink[1].right})`);
  assert.ok(ink[1].top > 1, `the words are above the button (${ink[1].top})`);

  const sides = sidesFor(shot, shot.targets, ink);
  const layout = layoutFeature(shot, await measureLabels(page, f.labels, sides, shot), sides);
  await page.setContent(featureHtml(f, shot, layout, featureColors(color, shot.color, "#f55"), src, true));
  assert.deepEqual(await page.locator(".label").allTextContents(), ["Words", "Go"]);
  assert.equal(await page.locator("svg rect").count(), 1); // the button has its own outline, so only the words get a ring
});

test("a crop: height cuts it short, and a wrong selector is named", async (t) => {
  if (!browser) return t.skip("no Chromium");
  await page.setContent(PAGE);
  const shot = await cropFeature(page, { name: "x", focus: "#card", height: 80 }, file, 2);
  assert.equal(shot.h, 80);
  assert.equal(shot.cut, true);
  await assert.rejects(cropFeature(page, { name: "x", focus: "#card", labels: [{ at: "#nope", text: "Nope" }] }, file, 2), /"Nope".*#nope/);
  await assert.rejects(cropFeature(page, { name: "x", focus: "#card", height: 50, labels: [{ at: "#go", text: "Go" }] }, file, 2), /outside the focus/);
});

test("labels: a selector that starts at the focus works, and a ring keeps clear of the words beside it", async (t) => {
  if (!browser) return t.skip("no Chromium");
  await page.setContent(`<div id="row" style="width:300px;font:16px sans-serif"><b>$144</b><span id="sold"> · 12 sold</span><span id="profit"> · $106 profit</span></div><div id="other"><i>$9 profit</i></div>`);
  await page.evaluate(() => document.querySelector("#profit").replaceChildren(" · ", "$106", " profit")); // three text nodes, as React writes it
  const take = (at) => cropFeature(page, { name: "x", focus: "#row", labels: [{ at, text: "Profit" }] }, file, 2).then((s) => ({ ...s, target: s.targets[0] }));
  const plain = await take("#profit"), chained = await take("#row >> text=/profit/");
  assert.deepEqual(chained.target, plain.target);
  await assert.rejects(take("#other >> text=/profit/"), /inside the focus/);
  const box = await page.locator("#profit").boundingBox(), sold = await page.locator("#sold").boundingBox();
  assert.ok(plain.target.w < box.width - 5, "the separator in front isn't part of the target");
  assert.ok(plain.target.gap > 0);
  const layout = layoutFeature(plain, [{ w: 60, h: 30 }], ["right"]), end = layout.crop.x + (sold.x + sold.width - (await page.locator("#row").boundingBox()).x) * layout.scale;
  assert.ok(layout.rings[0].x > end, `the ring starts after "sold" (${layout.rings[0].x} > ${end})`);
});

test("a crop: its text is what the crop shows, popups over it included, and not the rest of the page", async (t) => {
  if (!browser) return t.skip("no Chromium");
  await page.setContent(`<div id="card" style="width:300px;height:100px"><p>12 <b>Example</b> St</p></div>
    <div style="position:absolute;left:20px;top:60px">from a popup</div><p style="margin-top:200px">far below</p>`);
  const { text } = await cropFeature(page, { name: "x", focus: "#card" }, file, 2);
  assert.match(text, /12 Example St/);
  assert.match(text, /from a popup/);
  assert.doesNotMatch(text, /far below/);
});

test("sides: two labels share a side when that costs little, so the crop isn't squeezed from both", () => {
  const free = { left: 0, right: 0, top: 0, bottom: 0 }, crop = { w: 400, h: 380 };
  const targets = [{ x: 300, y: 60, w: 80, h: 20 }, { x: 120, y: 300, w: 140, h: 20 }]; // the second is a little nearer the left
  assert.deepEqual(sidesFor(crop, [targets[1]], [{ ...free, top: 9, bottom: 9 }]), ["left"]);
  assert.deepEqual(sidesFor(crop, targets, [free, { ...free, top: 9, bottom: 9 }]), ["right", "right"]);
  // Not when the shared side would cross other text, and never over a side that was asked for.
  assert.deepEqual(sidesFor(crop, targets, [{ ...free, left: 20, top: 20, bottom: 20 }, { ...free, right: 20, top: 20, bottom: 20 }]), ["right", "left"]);
  assert.deepEqual(sidesFor(crop, targets, [free, free], ["left", "right"]), ["left", "right"]);
});

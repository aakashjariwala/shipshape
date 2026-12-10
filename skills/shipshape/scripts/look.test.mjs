import { test } from "node:test";
import assert from "node:assert/strict";
import { accentFromPixels, backdrop, chrome, diagramTheme, fromHsl, hex, parseColor, toHsl } from "./look.mjs";

const pixels = (...runs) => {
  const out = [];
  for (const [rgb, n] of runs) for (let i = 0; i < n; i++) out.push(...rgb, 255);
  return out;
};

test("parseColor reads hex, short hex and rgb()", () => {
  assert.deepEqual(parseColor("#3dcb8c"), [61, 203, 140]);
  assert.deepEqual(parseColor("#fff"), [255, 255, 255]);
  assert.deepEqual(parseColor("rgb(47, 87, 155)"), [47, 87, 155]);
  assert.equal(parseColor("purple-ish"), null);
});

test("hsl round-trips", () => {
  for (const c of ["#2f579b", "#cfb991", "#3dcb8c", "#000000", "#ffffff"]) assert.equal(hex(fromHsl(toHsl(parseColor(c)))), c);
});

test("accent: the most common saturated color wins over grays and a small icon", () => {
  const px = pixels([[245, 247, 251], 6000], [[30, 30, 30], 2000], [[47, 87, 155], 900], [[220, 40, 40], 20]);
  const a = parseColor(accentFromPixels(px));
  assert.ok(Math.abs(a[0] - 47) < 3 && Math.abs(a[2] - 155) < 3, `got ${a}`);
});

test("accent: an all-gray app has none", () => {
  assert.equal(accentFromPixels(pixels([[250, 250, 250], 5000], [[24, 24, 27], 3000], [[120, 120, 120], 500])), null);
});

test("accent: a few colored pixels are noise, not the app's color", () => {
  assert.equal(accentFromPixels(pixels([[250, 250, 250], 9990], [[61, 203, 140], 10])), null);
});

test("backdrop is a deep shade of the accent, and neutral without one", () => {
  const { base, css } = backdrop("#3dcb8c");
  const [h, , l] = toHsl(parseColor(base));
  assert.ok(Math.abs(h - toHsl(parseColor("#3dcb8c"))[0]) < 4, "keeps the hue");
  assert.ok(l < 0.12, "deep");
  assert.match(css, /radial-gradient/);
  assert.doesNotMatch(css, /124,92,255|0,200,180/, "not the old violet/teal");
  const [, s] = toHsl(parseColor(backdrop(null).base));
  assert.ok(s < 0.1, "neutral");
});

test("browser chrome follows the app's color scheme", () => {
  assert.equal(chrome("light").win, "#ffffff");
  assert.equal(chrome("dark").win, "#18181b");
});

test("diagram theme: GitHub page colors, the accent on lines, readable on both", () => {
  const light = diagramTheme("#cfb991", "light");
  const dark = diagramTheme("#cfb991", "dark");
  assert.equal(light.page, "#ffffff");
  assert.equal(dark.page, "#0d1117");
  assert.ok(toHsl(parseColor(light.line))[2] < 0.5, "deeper on light");
  assert.ok(toHsl(parseColor(dark.line))[2] > 0.5, "lighter on dark");
  assert.equal(diagramTheme(null, "dark").themeVariables.edgeLabelBackground, "#0d1117");
});

test("accent from UI colors: gold buttons beat blue links and a green map", async () => {
  const { accentFromColors } = await import("./look.mjs");
  const pairs = [
    ...Array(6).fill(["rgb(207, 185, 145)", 4]), // gold buttons
    ...Array(8).fill(["rgb(13, 110, 253)", 1]), // default blue links
    ["rgb(0, 0, 0)", 3], // black navbar
    ["rgba(0, 0, 0, 0)", 4], // transparent buttons don't count
  ];
  const a = parseColor(accentFromColors(pairs));
  assert.ok(Math.abs(a[0] - 207) < 3 && Math.abs(a[1] - 185) < 3, `got ${a}`);
  assert.equal(accentFromColors([["rgb(24,24,27)", 4], ["rgb(250,250,250)", 3]]), null);
});

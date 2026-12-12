import { test } from "node:test";
import assert from "node:assert/strict";
import { planCamera, cameraAt, cursorAt, tapAt, captionAt, zoomFor, stageTransform } from "./demo.mjs";

const view = { width: 1280, height: 800 };
const btn = (x, y) => ({ x, y, width: 120, height: 36 });

test("zooms in on a small target and back out", () => {
  const keys = planCamera([{ t: 3, kind: "target", box: btn(100, 100), click: true, captioned: true }], view, { end: 10 });
  assert.equal(cameraAt(keys, 0).z, 1);
  const at = cameraAt(keys, 3);
  assert.equal(at.z, 1.4, "zoomed in by the time of the click");
  assert.equal(at.x, 160);
  assert.equal(cameraAt(keys, 9.5).z, 1);
});

test("tall targets don't zoom; wide ones zoom on the click point", () => {
  assert.equal(zoomFor({ x: 0, y: 0, width: 1000, height: 600 }, view, 1.8), 1);
  const phone = { width: 393, height: 852 };
  assert.equal(zoomFor({ x: 20, y: 600, width: 350, height: 44 }, phone, 1.5), 1.5, "full-width phone button");
  assert.ok(zoomFor({ x: 0, y: 0, width: 1100, height: 40 }, view, 1.8) > 1.15, "long text field");
  assert.equal(planCamera([{ t: 2, kind: "target", box: { x: 0, y: 0, width: 1000, height: 600 } }], view).length, 1);
});

test("close actions share one zoom and pan; a scroll in between pulls out", () => {
  const two = [
    { t: 2, kind: "target", box: btn(100, 100), click: true, captioned: true },
    { t: 3.5, kind: "target", box: btn(900, 500), click: true, captioned: true },
  ];
  const keys = planCamera(two, view, { end: 10 });
  const mid = cameraAt(keys, 2.8);
  assert.equal(mid.z, 1.4, "stays zoomed between the clicks");
  assert.equal(cameraAt(keys, 3.5).x, 960);

  const broken = planCamera([two[0], { t: 2.6, kind: "break" }, two[1]], view, { end: 10 });
  assert.ok(cameraAt(broken, 2.6).z < 1.05, `out by the scroll (${cameraAt(broken, 2.6).z})`);
});

test("keyframes never go back in time", () => {
  const evs = [0.2, 0.5, 0.9, 4, 4.1, 9.9].map((t, i) => ({ t, kind: "target", box: btn(100 * i, 80 * i), click: true, captioned: true }));
  const keys = planCamera(evs, view, { end: 10 });
  for (let i = 1; i < keys.length; i++) assert.ok(keys[i].t >= keys[i - 1].t, `key ${i}`);
});

test("cursor glides to the target and ripples on click", () => {
  const evs = [{ t: 3, kind: "target", box: btn(100, 100), click: true, captioned: true }];
  assert.equal(cursorAt(evs, 0.5, view).opacity, 0);
  const at = cursorAt(evs, 3.1, view);
  assert.deepEqual([at.x, at.y], [160, 118]);
  assert.ok(at.ripple > 0 && at.ripple < 1);
  assert.equal(cursorAt(evs, 5, view).ripple, null);
  assert.equal(cursorAt([], 1, view), null);
});

test("captions fade in, hand over and can be cleared", () => {
  const evs = [
    { t: 0, kind: "caption", text: "Open the app" },
    { t: 4, kind: "caption", text: "Draft a post" },
    { t: 7, kind: "caption", text: "" },
  ];
  assert.equal(captionAt(evs, 2, 10).text, "Open the app");
  assert.equal(captionAt(evs, 2, 10).opacity, 1);
  assert.ok(captionAt(evs, 3.9, 10).opacity < 0.5);
  assert.equal(captionAt(evs, 5, 10).text, "Draft a post");
  assert.equal(captionAt(evs, 8, 10), null);
});

test("the stage never shows past its edges when zoomed", () => {
  const stage = { width: 1280, height: 884 };
  const id = (p) => p;
  const corner = stageTransform({ z: 1.8, x: 0, y: 0 }, stage, id);
  assert.deepEqual([corner.tx, corner.ty], [0, 0]);
  const far = stageTransform({ z: 1.8, x: 1280, y: 884 }, stage, id);
  assert.equal(Math.round(far.tx), Math.round(1280 * -0.8));
  assert.deepEqual(stageTransform({ z: 1, x: 640, y: 400 }, stage, id), { tx: 0, ty: 0, z: 1 });
});

test("a step can opt out of zooming", () => {
  const keys = planCamera([{ t: 3, kind: "target", box: btn(100, 100), click: true, captioned: true, zoom: false }], view, { end: 10 });
  assert.equal(cameraAt(keys, 3).z, 1);
});

test("holds through typing, then eases out soon after", () => {
  const keys = planCamera([{ t: 2, end: 5, kind: "target", box: btn(100, 100), typing: true }], view, { end: 12 });
  assert.equal(cameraAt(keys, 4.9).z, 1.4, "still in while typing");
  assert.equal(cameraAt(keys, 7).z, 1, "out within a second and a half of the last keystroke");
});

test("a zoom with no room to move calmly is skipped, not rushed", () => {
  const keys = planCamera([{ t: 2, kind: "target", box: btn(100, 100), click: true, captioned: true }, { t: 2.3, kind: "break" }], view, { end: 10 });
  assert.equal(keys.length, 1);
});

test("moves are gentle: no zoom change faster than a sine ease over 0.9 s", () => {
  const keys = planCamera([{ t: 3, kind: "target", box: btn(100, 100), click: true, captioned: true }], view, { end: 10 });
  let fastest = 0;
  for (let t = 0; t < 10; t += 1 / 30) fastest = Math.max(fastest, Math.abs(cameraAt(keys, t + 1 / 30).z - cameraAt(keys, t).z) * 30);
  assert.ok(fastest <= (0.4 * Math.PI) / 2 / 0.9 + 0.01, `peak zoom speed ${fastest.toFixed(2)}/s`);
});

const click = (t, more = {}) => ({ t, kind: "target", box: btn(100, 100), click: true, ...more });
const zoomTimes = (keys) => keys.filter((k, i) => k.z === 1 && keys[i + 1]?.z > 1).map((k, i) => keys[keys.indexOf(k) + 1].t);

test("a busy flow zooms at most twice, on the captioned and typed moments", () => {
  const evs = [click(3), click(7.5), click(12, { captioned: true }), click(17), { ...click(22), click: false, typing: true, end: 24 }, click(30)];
  assert.deepEqual(zoomTimes(planCamera(evs, view, { end: 34 })), [12, 22]);
});

test("a short demo zooms once", () => {
  assert.equal(zoomTimes(planCamera([click(2, { captioned: true }), click(7, { captioned: true })], view, { end: 9 })).length, 1);
});

test("marked steps are the only ones that zoom", () => {
  const evs = [click(3, { captioned: true }), click(9, { zoom: true }), click(15, { captioned: true })];
  assert.deepEqual(zoomTimes(planCamera(evs, view, { end: 20 })), [9]);
});

test("plain clicks and hovers don't zoom on their own, and a long run of clicks doesn't keep the camera in", () => {
  assert.deepEqual(zoomTimes(planCamera([click(3, { click: false, hover: true })], view, { end: 12 })), []);
  assert.deepEqual(zoomTimes(planCamera([click(3), click(9)], view, { end: 14 })), []);
  const run = Array.from({ length: 10 }, (_, i) => click(3 + i * 1.5, { captioned: true }));
  assert.equal(cameraAt(planCamera(run, view, { end: 25 }), 10).z, 1);
});

test("a fingertip shows only around a tap, and never for a hover", () => {
  const evs = [click(3), click(6, { click: false, hover: true })];
  assert.equal(tapAt(evs, 2.5), null);
  const at = tapAt(evs, 3.1);
  assert.deepEqual([at.x, at.y, at.opacity], [160, 118, 1]);
  assert.ok(at.ripple > 0);
  assert.equal(tapAt(evs, 4), null);
  assert.equal(tapAt(evs, 6.1), null);
});

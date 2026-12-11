// Camera, cursor and caption timing for the demo: the recording is re-rendered on a stage that zooms in
// where each click lands, eases back out when the action moves on, draws a cursor that glides between
// targets, and shows each step's caption. Pure functions of the recorded events, so they're testable.
//
// Events (times in seconds from the start of the recording, points in the app's CSS px):
//   { t, kind: "target", box: {x, y, width, height}, click: bool, zoom?: false }  a click, hover, type, fill or select
//   { t, kind: "break" }                                             a goto or scroll: the camera pulls out
//   { t, kind: "caption", text }                                     the caption from here on ("" hides it)

const LEAD = 0.55; // seconds the zoom-in starts before the first action of a group
const HOLD = 1.1; // seconds the camera stays in after the last action of a group
const OUT = 0.6; // seconds the zoom-out takes
const GAP = 2.6; // actions closer than this share one zoom (the camera pans between them)

export const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);
const lerp = (a, b, u) => a + (b - a) * u;
const center = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/**
 * How far to zoom so the target sits comfortably in view. 1 means don't zoom. A wide target (a
 * full-width button on a phone, a long text field) zooms on the click point rather than being skipped;
 * only tall ones (a whole panel or card) don't zoom.
 */
export function zoomFor(box, view, maxZoom) {
  const w = Math.min(Math.max(box.width, 1), 0.28 * view.width);
  const z = Math.min((0.42 * view.width) / w, (0.42 * view.height) / Math.max(box.height, 1), maxZoom);
  return z < 1.15 ? 1 : z;
}

/**
 * Camera keyframes [{t, z, x, y}]: z is the zoom, (x, y) the app point the camera centers on (CSS px).
 * Actions within GAP of each other share one zoom; a goto or scroll ends a group early.
 */
export function planCamera(events, view, { maxZoom = 1.8, end = Infinity } = {}) {
  const targets = events.filter((e) => e.kind === "target" && e.box && e.zoom !== false);
  const breaks = events.filter((e) => e.kind === "break").map((e) => e.t);
  const groups = [];
  for (const e of targets) {
    const z = zoomFor(e.box, view, maxZoom);
    if (z === 1) continue;
    const g = groups.at(-1);
    const broken = g && breaks.some((b) => b > g.at(-1).t && b < e.t);
    if (g && !broken && e.t - g.at(-1).t < GAP) g.push({ ...e, z });
    else groups.push([{ ...e, z }]);
  }
  const mid = { x: view.width / 2, y: view.height / 2 };
  const keys = [{ t: 0, z: 1, ...mid }];
  let prevEnd = 0;
  for (const [gi, g] of groups.entries()) {
    const first = center(g[0].box);
    const inStart = Math.max(g[0].t - LEAD, prevEnd);
    keys.push({ t: inStart, z: 1, ...first }, { t: Math.max(g[0].t - 0.05, inStart + 0.3), z: g[0].z, ...first });
    for (let i = 1; i < g.length; i++) {
      const p = center(g[i].box);
      const from = keys.at(-1);
      keys.push({ ...from, t: Math.max(from.t, g[i].t - 0.6) }, { t: Math.max(from.t + 0.25, g[i].t - 0.05), z: g[i].z, ...p });
    }
    const last = keys.at(-1);
    const nextBreak = breaks.find((b) => b > g.at(-1).t) ?? Infinity;
    const nextGroup = groups[gi + 1] ? groups[gi + 1][0].t - LEAD : Infinity;
    const outStart = Math.max(last.t, Math.min(g.at(-1).t + HOLD, nextBreak - OUT, nextGroup - OUT, end - OUT));
    keys.push({ ...last, t: outStart }, { t: outStart + OUT, z: 1, x: last.x, y: last.y });
    prevEnd = outStart + OUT;
  }
  return keys;
}

export function cameraAt(keys, t) {
  if (t <= keys[0].t) return { z: keys[0].z, x: keys[0].x, y: keys[0].y };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (t < b.t) {
      const u = b.t > a.t ? ease((t - a.t) / (b.t - a.t)) : 1;
      return { z: lerp(a.z, b.z, u), x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) };
    }
  }
  const k = keys.at(-1);
  return { z: k.z, x: k.x, y: k.y };
}

/**
 * Where the cursor is (app CSS px), whether it's showing, and the click ripple (0..1, or null).
 * It fades in on its way to the first target, glides between targets and stays on the last.
 */
export function cursorAt(events, t, view) {
  const pts = events.filter((e) => e.kind === "target" && e.box).map((e) => ({ t: e.t, click: e.click, ...center(e.box) }));
  if (!pts.length) return null;
  const start = { t: pts[0].t - 1.4, x: view.width * 0.62, y: view.height * 0.78 };
  const all = [start, ...pts];
  let pos = { x: start.x, y: start.y };
  for (let i = 1; i < all.length; i++) {
    const a = all[i - 1], b = all[i];
    const leave = Math.max(a.t + 0.15, b.t - 0.75), arrive = b.t - 0.08;
    if (t < leave) { pos = { x: a.x, y: a.y }; break; }
    if (t < arrive) { const u = ease((t - leave) / Math.max(arrive - leave, 0.01)); pos = { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) }; break; }
    pos = { x: b.x, y: b.y };
  }
  const opacity = Math.max(0, Math.min(1, (t - start.t) / 0.35));
  const hit = pts.findLast((p) => p.click && t >= p.t && t < p.t + 0.5);
  return { ...pos, opacity, ripple: hit ? (t - hit.t) / 0.5 : null, press: hit && t < hit.t + 0.12 ? 1 : 0 };
}

/** The caption showing at time t, with its fade, or null. */
export function captionAt(events, t, end) {
  const caps = events.filter((e) => e.kind === "caption");
  const i = caps.findLastIndex((c) => c.t <= t);
  if (i < 0 || !caps[i].text) return null;
  const until = caps[i + 1]?.t ?? end;
  const opacity = Math.max(0, Math.min(1, (t - caps[i].t) / 0.25, (until - t) / 0.25));
  return { text: caps[i].text, opacity };
}

/** Maps the camera to the stage: the wrapper's translate for zoom z centered on stage point (sx, sy), kept in bounds. */
export function stageTransform(cam, stage, toStage) {
  const p = toStage(cam);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const tx = clamp(stage.width / 2 - cam.z * p.x, stage.width * (1 - cam.z), 0);
  const ty = clamp(stage.height / 2 - cam.z * p.y, stage.height * (1 - cam.z), 0);
  return { tx, ty, z: cam.z };
}

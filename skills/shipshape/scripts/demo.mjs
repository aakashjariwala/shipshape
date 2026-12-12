// Camera, cursor and caption timing for the demo: the recording is re-rendered on a stage that zooms in
// where each click lands, eases back out when the action moves on, draws a cursor that glides between
// targets, and shows each step's caption. Pure functions of the recorded events, so they're testable.
//
// Events (times in seconds from the start of the recording, points in the app's CSS px):
//   { t, end?, kind: "target", box: {x, y, width, height}, click: bool }  a click, hover, type, fill or select;
//       also typing / hover / captioned (bools, they rank the zooms) and zoom (the step's own true or false)
//   { t, kind: "break" }                                             a goto or scroll: the camera pulls out
//   { t, kind: "caption", text }                                     the caption from here on ("" hides it)

const MOVE = 0.9; // seconds each zoom in, zoom out or pan takes
const HOLD = 0.5; // seconds the camera stays in after the last action of a group ends
const GAP = 1.8; // actions closer than this share one zoom (the camera pans between them)
const MIN_IN = 0.5; // a zoom that can't take at least this long is skipped rather than rushed
const MAX_ZOOMS = 2; // zooms in one demo, or 1 when it's under SHORT seconds
const SHORT = 10;
const MAX_IN = 5; // actions later than this after the zoom-in don't keep the camera in
const REST = 2.5; // seconds the camera stays out between two zooms

// Sine ease: gentle start and stop, and half the top speed of a cubic, so moves never feel like a jump.
export const ease = (u) => -(Math.cos(Math.PI * u) - 1) / 2;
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
 * The zooms worth making, as groups of nearby actions. Zooming on every click makes a demo tiring, so
 * when steps are marked `zoom: true` only those zoom. Otherwise it picks one or two moments from the
 * captioned steps and typing, with a rest in between. A plain click or hover never earns one.
 */
function pickShots(events, view, { maxZoom, end }) {
  const all = events.filter((e) => e.kind === "target" && e.box && e.zoom !== false);
  const marked = all.filter((e) => e.zoom === true);
  const targets = marked.length ? marked : all.filter((e) => e.typing || (e.captioned && !e.hover));
  const breaks = events.filter((e) => e.kind === "break").map((e) => e.t);
  const doneAt = (e) => e.end ?? e.t;
  const groups = [];
  for (const e of targets) {
    if (zoomFor(e.box, view, maxZoom) === 1) continue;
    const g = groups.at(-1);
    const broken = g && breaks.some((b) => b > doneAt(g.at(-1)) && b < e.t);
    if (g && !broken && e.t - doneAt(g.at(-1)) < GAP) g.push(e);
    else groups.push([e]);
  }
  const shots = [];
  for (const group of groups) {
    const g = marked.length ? group : group.filter((e) => e.t - group[0].t <= MAX_IN);
    const lastDone = Math.max(...g.map(doneAt));
    const earliest = breaks.filter((b) => b <= g[0].t).at(-1) ?? 0;
    const nextBreak = breaks.find((b) => b > lastDone) ?? Infinity;
    const outStart = Math.min(lastDone + HOLD, nextBreak - MOVE, end - MOVE);
    if (g[0].t - earliest < MIN_IN || outStart < g[0].t) continue; // no room to move calmly
    const score = Math.max(...g.map((e) => (e.captioned ? 2 : 0) + (e.typing ? 2 : 0) + (e.click ? 1 : 0)));
    shots.push({ g, earliest, outStart, score });
  }
  if (marked.length) return shots;
  const room = end < SHORT ? 1 : MAX_ZOOMS;
  const picked = [];
  for (const s of [...shots].sort((x, y) => y.score - x.score || x.g[0].t - y.g[0].t)) {
    if (picked.length === room) break;
    const clear = (x, y) => y.g[0].t - MOVE - (x.outStart + MOVE) >= REST;
    if (picked.every((p) => clear(p, s) || clear(s, p))) picked.push(s);
  }
  return picked.sort((x, y) => x.g[0].t - y.g[0].t);
}

/**
 * Camera keyframes [{t, z, x, y}]: z is the zoom, (x, y) the app point the camera centers on (CSS px).
 * The zoom-in lands as the first action happens; actions within GAP share one zoom level and the camera
 * pans between them; it eases out HOLD after the last one ends (a target's `end`, e.g. when typing
 * finishes), or before a goto or scroll. A zoom with no room to move calmly is skipped.
 */
export function planCamera(events, view, { maxZoom = 1.4, end = Infinity } = {}) {
  const keys = [{ t: 0, z: 1, x: view.width / 2, y: view.height / 2 }];
  let prevEnd = 0;
  for (const { g, earliest, outStart } of pickShots(events, view, { maxZoom, end })) {
    const inStart = Math.max(g[0].t - MOVE, prevEnd, earliest);
    if (g[0].t - inStart < MIN_IN) continue;
    const z = Math.min(...g.map((e) => zoomFor(e.box, view, maxZoom)));
    const first = center(g[0].box);
    const shot = [{ t: inStart, z: 1, ...first }, { t: g[0].t, z, ...first }];
    for (const e of g.slice(1)) {
      const from = shot.at(-1);
      const arrive = Math.min(e.t, outStart);
      if (arrive - from.t < 0.4) continue; // too close to glide to: stay put
      shot.push({ ...from, t: Math.max(from.t, arrive - MOVE) }, { t: arrive, z, ...center(e.box) });
    }
    const last = shot.at(-1);
    const out = Math.max(last.t, outStart);
    shot.push({ ...last, t: out }, { t: out + MOVE, z: 1, x: last.x, y: last.y });
    keys.push(...shot);
    prevEnd = out + MOVE;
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

/**
 * Phones have no mouse: a fingertip shows up where a tap lands, presses, and lifts off. Null between
 * taps (and for hovers, which don't exist on touch). `scale` is the fingertip's size, 1 at rest.
 */
export function tapAt(events, t) {
  const IN = 0.28, OFF = 0.5;
  const hit = events.findLast((e) => e.kind === "target" && e.box && !e.hover && t >= e.t - IN && t < e.t + OFF);
  if (!hit) return null;
  const d = t - hit.t;
  const opacity = d < 0 ? ease((d + IN) / IN) : d < 0.2 ? 1 : 1 - ease((d - 0.2) / (OFF - 0.2));
  const scale = d < 0 ? lerp(1.35, 0.9, ease((d + IN) / IN)) : lerp(0.9, 1, Math.min(1, d / 0.2));
  return { ...center(hit.box), opacity, scale, ripple: d >= 0 ? d / OFF : null };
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

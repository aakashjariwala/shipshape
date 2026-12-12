// What film.mjs looks for in a finished film. Each sample is one moment (see probe() in templates/film/kit.js):
//   { t, pic, ink, heads: [{ id, text, box, o, words: [box] }], pieces: [{ name, box, o, blur }] }
// pic is a tiny copy of the picture (a flat list of 0–255 values), box is [x, y, w, h] on the 1920x1080 stage, o is opacity,
// ink is the share of the stage that isn't background,
// blur is how far a cutout is shown past the size it was captured at (1 = exactly sharp).
// These catch the mistakes seen in real films. They don't judge taste: still look at the sheets.

const W = 1920, H = 1080;
const hit = (a, b) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
// The biggest change anywhere in the picture. Two drawings of the same moment can differ by a level or two.
const change = (a, b) => a.pic.reduce((m, v, i) => Math.max(m, Math.abs(v - b.pic[i])), 0);
const sec = (t) => `${t.toFixed(1)}s`;

/** Stretches of consecutive samples where test(sample, previous) holds: [{ from, to, all }]. */
function runs(samples, test) {
  const out = [];
  let cur = null;
  samples.forEach((s, i) => {
    if (test(s, samples[i - 1])) (cur ??= { from: s.t, to: s.t, all: [] }, (cur.to = s.t), cur.all.push(s));
    else if (cur) (out.push(cur), (cur = null));
  });
  if (cur) out.push(cur);
  return out;
}

export function filmChecks(samples, dur) {
  const warn = [];
  if (dur < 7 || dur > 15) warn.push(`The film is ${sec(dur)}. Aim for 8–13 seconds.`);
  if (!samples[0].heads.some((h) => h.o > 0.9)) warn.push("The first frame has no headline. It's what people see before the film plays, so it has to read as a still.");
  if (change(samples[0], samples.at(-1)) > 12) warn.push("The last frame doesn't match the first, so the loop will jump. Bring shot 1 back in before the end.");

  for (const r of runs(samples, (s) => s.ink < 0.012)) if (r.to - r.from >= 0.2) warn.push(`Almost nothing on screen ${sec(r.from)}–${sec(r.to)}. Overlap the two shots, or carry something across.`);
  for (const r of runs(samples, (s, p) => p && change(s, p) <= 3)) if (r.to - r.from > 2.4) warn.push(`Nothing moves ${sec(r.from)}–${sec(r.to)}. Shorten the hold.`);

  const seen = new Map(); // headline id -> { text, readable, off }
  const over = new Map(), stacked = new Set(), edge = new Map();
  for (const s of samples) {
    const shown = s.heads.filter((h) => h.o > 0.35);
    for (const h of s.heads.filter((h) => h.o > 0.9)) {
      // Line boxes touch when the line height is tight, so only count words that really cover each other.
      (h.words ?? []).forEach((a, i) => { for (const b of h.words.slice(i + 1)) if (hit(a, b) > 0.4 * Math.min(a[2] * a[3], b[2] * b[3])) stacked.add(h.text); });
      const e = seen.get(h.id) ?? { text: h.text, times: 0, off: false };
      e.times++;
      const [x, y, w, ht] = h.box;
      if (x < 40 || y < 30 || x + w > W - 40 || y + ht > H - 30) e.off = true;
      seen.set(h.id, e);
    }
    for (const p of s.pieces.filter((p) => p.o > 0.9)) {
      const [x, y, w, h] = p.box, gaps = [x, y, W - x - w, H - y - h];
      if (gaps.some((g) => g > 1 && g < 24)) edge.set(p.name, (edge.get(p.name) ?? 0) + 1);
    }
    const clash = (a, b) => {
      const k = `${a}|${b}`, e = over.get(k) ?? { a, b, from: s.t, to: s.t };
      e.to = s.t;
      over.set(k, e);
    };
    shown.forEach((h, i) => {
      for (const g of shown.slice(i + 1)) if (hit(h.box, g.box) > 400) clash(`"${h.text}"`, `"${g.text}"`);
      for (const p of s.pieces) if (p.o > 0.25 && hit(h.box, p.box) > 0.02 * h.box[2] * h.box[3]) clash(`"${h.text}"`, `the ${p.name} cutout`);
    });
  }
  for (const { a, b, from, to } of over.values()) warn.push(`${a} overlaps ${b} at ${sec(from)}${to > from ? `–${sec(to)}` : ""}. If it's meant to sit behind the headline, mark it with data-behind.`);
  const step = samples.length > 1 ? samples[1].t - samples[0].t : dur;
  for (const e of seen.values()) {
    if (e.off) warn.push(`"${e.text}" runs off the frame, or sits too close to its edge.`);
    const need = Math.max(0.9, 0.3 * e.text.split(/\s+/).length + 0.5);
    if (e.times * step < need - 0.01) warn.push(`"${e.text}" is fully readable for only ${sec(e.times * step)}. Give it ${sec(need)} or more.`);
  }
  for (const text of stacked) warn.push(`The words of "${text}" sit on top of each other. Check the headline's line breaks and CSS.`);
  for (const [name, n] of edge) if (n * step >= 0.8) warn.push(`The ${name} cutout stops just short of the frame's edge. Leave a real margin, or let it run off.`);
  const soft = new Map();
  for (const s of samples) for (const p of s.pieces) if (p.o > 0.5 && p.blur > 1.15) soft.set(p.name, Math.max(soft.get(p.name) ?? 0, p.blur));
  for (const [name, b] of soft) warn.push(`The ${name} cutout is shown ${b.toFixed(1)}x larger than it was captured, so it looks soft. Raise dpr in cuts.mjs.`);
  return warn;
}

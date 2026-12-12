// What every film shares: timing curves, real-UI cutouts, headlines. No shots, layout or look in here.
const $ = (id) => document.getElementById(id);
const cl = (x) => Math.min(1, Math.max(0, x)), mix = (a, b, k) => a + (b - a) * k;
const P = (t, start, length) => cl((t - start) / length); // progress 0..1 of a move that starts at `start`
const out = (x) => 1 - Math.pow(1 - x, 4); // things arriving
const inn = (x) => x * x * x; // things leaving
const io = (x) => (x < 0.5 ? 8 * x ** 4 : 1 - Math.pow(-2 * x + 2, 4) / 2); // things travelling from one place to another
const bump = (x) => Math.sin(Math.PI * x); // there and back: a button press, a small pop
const drop = (s) => (s <= 0 ? 0 : 1 - Math.exp(-7.5 * s) * (Math.cos(8 * s) + 0.94 * Math.sin(8 * s))); // lands with one small settle, s in seconds

/** A piece of the real app: the box [x, y, w, h] (in the app's own pixels) of cutout `name`, shown at `scale`.
    r: corner radius in app pixels. pad: extra app pixels around the box, for focus rings. */
function piece(name, [x, y, w, h], scale, { r = 0, pad = 0 } = {}) {
  const d = document.createElement("div"), B = BOX[name];
  if (!B) throw new Error(`no cutout called "${name}" (have: ${Object.keys(BOX).join(", ")})`);
  x -= pad; y -= pad; w += 2 * pad; h += 2 * pad;
  d.className = "piece"; d.dataset.name = name; d.dataset.w = w;
  Object.assign(d.style, { position: "absolute", left: 0, top: 0, transformOrigin: "0 0", width: w * scale + "px", height: h * scale + "px", borderRadius: r * scale + "px",
    background: `url(parts/${name}.png) ${-x * scale}px ${-y * scale}px / ${B.w * scale}px auto no-repeat` });
  return d;
}
/** Put an element at x, y (stage pixels) with an opacity and scale. Call it for every element in every render(t).
    more: any CSS transform on top, like "rotate(6deg)" or "scaleY(.2)". It turns around the element's transform-origin. */
const at = (e, x, y, opacity = 1, scale = 1, more = "") => { e.style.transform = `translate(${x}px,${y}px) scale(${scale}) ${more}`; e.style.opacity = opacity; e.style.visibility = opacity < 0.002 ? "hidden" : "visible"; };
/** Fill <div id=id class=h> with a headline. "|" breaks the line. */
function headline(id, text) { $(id).innerHTML = text.split("|").map((l) => `<div>${l.trim().split(" ").map((w) => `<span>${w}</span>`).join("")}</div>`).join(""); }
/** The headline arrives word by word at `from` and leaves at `to`. */
function words(id, t, from, to, x, y) {
  const e = $(id), k = inn(P(t, to, 0.3));
  at(e, x, y - 22 * k, t < from || k >= 1 ? 0 : 1 - k);
  [...e.querySelectorAll("span")].forEach((s, i) => { const q = out(P(t, from + i * 0.07, 0.7)); s.style.transform = `translateY(${(1 - q) * 0.42}em)`; s.style.opacity = cl(q * 1.3); s.style.filter = q < 0.98 ? `blur(${(1 - q) * 10}px)` : "none"; });
}
/** The first headline: already there at t = 0, leaves at `to`, and is back from `back` on, so the loop has no seam. */
function opener(id, t, to, back, x, y) {
  if (t < back) return words(id, t, -9, to, x, y);
  const q = out(P(t, back, 0.45));
  words(id, t, -9, 1e9, x, y + (1 - q) * 22);
  $(id).style.opacity = q;
}

// For film.mjs: what's on stage right now, so it can warn about overlaps, empty moments and soft cutouts.
function probe() {
  const shown = (e) => { let o = 1; for (let n = e; n && n !== document.body; n = n.parentElement) { const c = getComputedStyle(n); if (c.visibility === "hidden" || c.display === "none") return 0; o *= Number(c.opacity); } return o; };
  const box = (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; };
  const on = ([x, y, w, h]) => w > 1 && h > 1 && x < 1920 && y < 1080 && x + w > 0 && y + h > 0;
  const heads = [...document.querySelectorAll(".h")].map((e) => { const s = [...e.querySelectorAll("span")], b = s.map(box), x = Math.min(...b.map((r) => r[0])), y = Math.min(...b.map((r) => r[1]));
    return { id: e.id, words: b, text: s.map((n) => n.textContent).join(" "), o: s.length ? Math.min(...s.map(shown)) : 0, box: s.length ? [x, y, Math.max(...b.map((r) => r[0] + r[2])) - x, Math.max(...b.map((r) => r[1] + r[3])) - y] : [0, 0, 0, 0] }; }).filter((h) => h.o > 0 && on(h.box));
  const pieces = [...document.querySelectorAll(".piece")].filter((e) => !e.closest("[data-behind]")).map((e) => ({ name: e.dataset.name, o: shown(e), box: box(e), blur: e.getBoundingClientRect().width / e.dataset.w / (BOX[e.dataset.name].dpr ?? 4) })).filter((p) => p.o > 0 && on(p.box));
  return { heads, pieces };
}

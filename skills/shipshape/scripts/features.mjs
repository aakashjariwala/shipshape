// Feature shots: a close-up of one part of the app with short labels pointing at the real elements in it.
// capture.mjs takes them from "features" in capture.json. The crop sits on the app's own background color and
// the labels use the app's own font, so the image looks like the app and not like a template.
import { parseColor, hex, toHsl, fromHsl } from "./look.mjs";

const WIDTH = 1000; // css px: a README column shows this at about 80%
const EDGE = 44; // space inside the panel
const LEAD = 46; // how far a label sits from the crop
const GAP = 18; // between two labels
const LABEL_MAX = 250; // a label beside the crop wraps at this width
const MAX_SCALE = 1.7, MAX_CROP_HEIGHT = 820;
const MAX_LABELS = 4, MAX_LABEL_TEXT = 40;

/** What's wrong with the "features" list, as one message. Null when it's fine. */
export function featureProblem(features, pages) {
  if (!Array.isArray(features)) return `"features" must be a list.`;
  const names = new Set(pages.map((p) => p.name));
  for (const [i, f] of features.entries()) {
    const at = `features[${i}]${f?.name ? ` ("${f.name}")` : ""}`;
    if (!/^[\w-]+$/.test(f?.name ?? "")) return `${at} needs a "name" made of letters, numbers and dashes: it becomes the file name.`;
    if (names.has(f.name)) return `${at}: something else is already called that. Pick another name.`;
    names.add(f.name);
    if (!f.focus?.length) return `${at} needs a "focus": the selector of the part to show (or a list of them).`;
    if (f.page && !pages.some((p) => p.name === f.page)) return `${at}: there's no page called "${f.page}".`;
    if (!f.page && !f.path) return `${at} needs a "page" (one from "pages", reusing its path and steps) or its own "path".`;
    const bad = (f.labels ?? []).find((l) => !l?.at || !l?.text);
    if (bad) return `${at}: every label needs "at" (a selector) and "text".`;
    const side = (f.labels ?? []).find((l) => l.side && !["left", "right", "top", "bottom"].includes(l.side));
    if (side) return `${at}: a label's "side" is left, right, top or bottom, not "${side.side}".`;
  }
  return null;
}

/** The page a feature opens: its own settings on top of the ones from the page it names. Steps run one after the other. */
export function featurePage(f, pages) {
  const from = pages.find((p) => p.name === f.page) ?? {};
  return {
    ...from, ...f,
    before: [...(from.before ?? []), ...(f.before ?? [])],
    phone: f.phone ?? from.desktop === false,
  };
}

// ---------------------------------------------------------------- taking the crop

/**
 * Screenshot the feature on an open page. Returns what the drawing needs: the crop's size, each label's
 * target inside it, and the app's font and colors.
 */
export async function cropFeature(page, f, file, dpr) {
  const list = [f.focus].flat();
  const els = list.map((sel) => page.locator(sel).filter({ visible: true }).first());
  for (const [i, el] of els.entries()) {
    await el.waitFor({ state: "visible", timeout: 10_000 }).catch(() => { throw new Error(`focus "${list[i]}" never became visible`); });
  }
  await els[0].scrollIntoViewIfNeeded();
  // A hover step at the end is there for what it opens (a menu, a tooltip). Otherwise the mouse leaves no hover color.
  if (!f.before?.at(-1)?.hover) await page.mouse.move(0, 0);
  await page.addStyleTag({ content: "*{caret-color:transparent!important}" });
  const handles = await Promise.all(els.map((el) => el.elementHandle()));
  // Tab bars, sticky headers and chat bubbles sit on top of whatever is under them, so they'd cover the crop.
  await page.evaluate((focus) => {
    for (const el of document.querySelectorAll("body *")) {
      if (!/fixed|sticky/.test(getComputedStyle(el).position)) continue;
      if (focus.some((f) => el.contains(f) || f.contains(el))) continue;
      el.style.setProperty("visibility", "hidden", "important");
    }
  }, handles);
  await page.waitForTimeout(300);
  const boxes = await Promise.all(handles.map((h) => h.evaluate((el) => {
    const r = el.getBoundingClientRect(), c = getComputedStyle(el);
    // A shadow or ring is drawn outside its element's box, so leave room for one on the focus or touching its edge.
    const ring = (s) => s.boxShadow.split(/,(?![^(]*\))/).some((x) => x !== "none" && !/^\s*rgba\(0, 0, 0, 0\)/.test(x)) || (s.outlineStyle !== "none" && parseFloat(s.outlineWidth));
    const touching = [...el.querySelectorAll("*")].some((n) => {
      const b = n.getBoundingClientRect();
      return b.width && (b.left - r.left < 2 || r.right - b.right < 2 || b.top - r.top < 2 || r.bottom - b.bottom < 2) && ring(getComputedStyle(n));
    });
    const room = ring(c) ? 12 : touching ? 3 : 0;
    return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height, room };
  })));
  const pad = f.pad ?? Math.max(...boxes.map((b) => b.room));
  const limit = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad), y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
  const clip = {
    x, y,
    width: Math.min(limit[0], Math.max(...boxes.map((b) => b.x + b.w)) + pad) - x,
    height: Math.min(limit[1], Math.max(...boxes.map((b) => b.y + b.h)) + pad) - y,
  };
  // "height" shows only the top of something long, like the first rows of a list. It fades out at the bottom.
  const cut = Boolean(f.height && f.height < clip.height);
  if (cut) clip.height = f.height;
  const targets = [];
  for (const l of f.labels ?? []) {
    let hit = null;
    for (const el of els) {
      const inside = el.locator(l.at).filter({ visible: true }).first();
      if ((await inside.count()) && (hit = inside)) break;
      // "#card >> text=Total" with "#card" as the focus: the focus isn't inside itself, so look from the page.
      const box = await el.elementHandle();
      for (const any of await page.locator(l.at).filter({ visible: true }).all()) {
        if (await any.evaluate((n, root) => root.contains(n), box)) { hit = any; break; }
      }
      if (hit) break;
    }
    if (!hit) throw new Error(`label "${l.text}": nothing visible matches "${l.at}" inside the focus`);
    const b = await hit.evaluate((n) => {
      // Plain text gets the box of its words, not of the wide block they sit in.
      const c = getComputedStyle(n);
      const plain = [...n.children].every((k) => getComputedStyle(k).display === "inline") && !n.querySelector("img,svg") && n.textContent.trim() && !/^(BUTTON|INPUT|TEXTAREA|SELECT)$/.test(n.tagName) && /^rgba\(.*, 0\)$/.test(c.backgroundColor) && !parseFloat(c.borderTopWidth);
      const words = document.createRange();
      words.selectNodeContents(n);
      let gap = Infinity;
      if (plain) {
        // " · $12 profit": the dot only separates it from the text before it, so it isn't part of the target.
        const nodes = (root) => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), out = []; while (w.nextNode()) if (w.currentNode.data.trim()) out.push(w.currentNode); return out; };
        // One piece of text can be several nodes ("· ", "$12", " profit"), and React writes it that way.
        const own = nodes(n), skip = /[\s·•|,–—-]/;
        const starts = own.map((t) => [...t.data].findIndex((ch) => !skip.test(ch))), i = starts.findIndex((at) => at >= 0), j = starts.findLastIndex((at) => at >= 0);
        if (i >= 0) {
          const last = own[j].data;
          let end = last.length;
          while (skip.test(last[end - 1])) end--;
          words.setStart(own[i], starts[i]);
          words.setEnd(own[j], end);
        }
        // How close the next words on the same line are, so the ring can stay clear of them.
        const at = words.getBoundingClientRect();
        for (const t of nodes(n.parentElement)) {
          if (own.includes(t)) continue;
          const other = document.createRange();
          other.setStart(t, t.data.length - t.data.trimStart().length);
          other.setEnd(t, t.data.trimEnd().length);
          for (const o of other.getClientRects()) {
            if (o.width && o.top < at.bottom - 2 && o.bottom > at.top + 2) gap = Math.min(gap, Math.max(0, o.left >= at.right - 1 ? o.left - at.right : at.left - o.right));
          }
        }
      }
      const r = (plain ? words : n).getBoundingClientRect();
      return { gap: gap === Infinity ? null : gap, x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height, radius: parseFloat(c.borderTopLeftRadius) || 0,
        // A button or field already has an outline of its own; a second one around it is clutter.
        control: n.matches("button,input,textarea,select,[role=button],[role=radio],[role=tab],[role=switch]") && (!/^rgba\(.*, 0\)$/.test(c.backgroundColor) || parseFloat(c.borderTopWidth) > 0) };
    });
    const left = Math.max(0, b.x - x), top = Math.max(0, b.y - y);
    const right = Math.min(clip.width, b.x + b.w - x), bottom = Math.min(clip.height, b.y + b.h - y);
    if (right <= left || bottom <= top) throw new Error(`label "${l.text}": "${l.at}" is outside the focus`);
    targets.push({ x: left, y: top, w: right - left, h: bottom - top, radius: b.radius, control: b.control, gap: b.gap });
  }
  await page.screenshot({ path: file, clip, fullPage: true, animations: "disabled" });
  // Everything written inside the crop, for the privacy scan: the focus, and anything else drawn over or between it.
  const text = await page.evaluate(({ x, y, width, height }) => {
    const shows = (b) => b.width && b.left + scrollX < x + width && b.right + scrollX > x && b.top + scrollY < y + height && b.bottom + scrollY > y;
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), r = document.createRange(), blocks = new Set();
    while (walk.nextNode()) {
      const n = walk.currentNode;
      if (!n.data.trim()) continue;
      r.selectNodeContents(n);
      if (![...r.getClientRects()].some(shows)) continue;
      let block = n.parentElement;
      while (block.parentElement && getComputedStyle(block).display.startsWith("inline")) block = block.parentElement;
      blocks.add(block);
    }
    const fields = [...document.querySelectorAll("input:not([type=password]),textarea")].filter((f) => shows(f.getBoundingClientRect())).map((f) => f.value);
    return [...blocks].map((b) => b.innerText).concat(fields).join("\n");
  }, clip);
  const look = await handles[0].evaluate((el, [x, y, right, bottom]) => {
    const c = getComputedStyle(el);
    // Where the crop's corner is also the rounded corner of a box around it, that box's surroundings show: round it off.
    const radii = [0, 0, 0, 0];
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const b = n.getBoundingClientRect(), s = getComputedStyle(n), near = (p, q) => Math.abs(p - q) < 1.5;
      const l = near(b.left + scrollX, x), t = near(b.top + scrollY, y), r = near(b.right + scrollX, right), d = near(b.bottom + scrollY, bottom);
      [[l && t, s.borderTopLeftRadius], [r && t, s.borderTopRightRadius], [r && d, s.borderBottomRightRadius], [l && d, s.borderBottomLeftRadius]]
        .forEach(([hit, v], i) => hit && (radii[i] = Math.max(radii[i], parseFloat(v) || 0)));
    }
    let behind = null;
    for (let n = el.parentElement; n && !behind; n = n.parentElement) {
      const b = getComputedStyle(n).backgroundColor;
      if (!/^rgba\(.*, 0(\.\d+)?\)$/.test(b)) behind = b;
    }
    return { font: c.fontFamily, color: c.color, behind: behind ?? "rgb(255, 255, 255)", radii };
  }, [clip.x, clip.y, clip.x + clip.width, clip.y + clip.height]);
  return { w: clip.width, h: clip.height, dpr, cut, targets, text, ...look };
}

/** The page's @font-face rules for one font, with the files it loaded written into them. `loaded`: url → Buffer. */
export async function fontCss(page, family, loaded) {
  const want = family.split(",")[0].replace(/["']/g, "").trim();
  const rules = await page.evaluate((want) => [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } })
    .filter((r) => r instanceof CSSFontFaceRule && r.style.getPropertyValue("font-family").replace(/["']/g, "").trim() === want)
    .map((r) => ({ css: r.cssText, base: r.parentStyleSheet.href ?? location.href })), want);
  return rules.flatMap(({ css, base }) => {
    const urls = [...css.matchAll(/url\(["']?([^"')]+)/g)].map((m) => new URL(m[1], base).href);
    const url = urls.find((u) => loaded.has(u));
    return url ? [css.replace(/src:[^;}]+/, `src: url("data:font/${url.match(/\.(woff2?|ttf|otf)\b/)?.[1] ?? "woff2"};base64,${loaded.get(url).toString("base64")}")`)] : [];
  }).join("\n");
}

// ---------------------------------------------------------------- layout

/** Move boxes along one axis so none overlap, staying as close as possible to where they want to be. */
export function spread(wants, sizes, gap, from, to) {
  const order = wants.map((_, i) => i).sort((a, b) => wants[a] - wants[b]);
  const at = wants.map((w, i) => w - sizes[i] / 2);
  let edge = from;
  for (const i of order) { at[i] = Math.max(at[i], edge); edge = at[i] + sizes[i] + gap; }
  edge = to;
  for (const i of [...order].reverse()) { at[i] = Math.min(at[i], edge - sizes[i]); edge = at[i] - gap; }
  return at;
}

/**
 * Which side of the crop each label goes on. `ink[i][side]` is how much of the app a line from target i to that
 * side runs over (edges crossed, see readCrop): a line through other text is worse than a longer one. Labels
 * beside a wide crop shrink it, and ones above or below a tall crop make it taller, so those cost a little too.
 * Labels on both the left and the right squeeze the crop from two sides, so the sides are picked together.
 */
const BOTH_SIDES = 2.5;
export function sidesFor({ w, h }, targets, ink, wanted = []) {
  const wide = w / h > 1.5;
  const costs = targets.map((t, i) => {
    const cost = {
      right: (w - t.x - t.w) / w * 3 + (wide ? 1.6 : 0),
      left: t.x / w * 3 + (wide ? 1.6 : 0) + 0.12,
      bottom: (h - t.y - t.h) / h * 3 + (wide ? 0 : 1.6),
      top: t.y / h * 3 + (wide ? 0 : 1.6),
    };
    return wanted[i] ? { [wanted[i]]: 0 } : Object.fromEntries(Object.entries(cost).map(([side, c]) => [side, c + ink[i][side]]));
  });
  // With one of left and right ruled out, or with both allowed for a price: whichever is cheapest over all labels.
  const pick = (without) => {
    const sides = costs.map((c) => Object.keys(c).filter((s) => s !== without || Object.keys(c).length === 1).reduce((a, b) => (c[b] < c[a] ? b : a)));
    const total = sides.reduce((sum, s, i) => sum + costs[i][s], 0) + (sides.includes("left") && sides.includes("right") ? BOTH_SIDES : 0);
    return { sides, total };
  };
  return [pick(), pick("left"), pick("right")].reduce((a, b) => (b.total < a.total ? b : a)).sides;
}

/**
 * Where everything goes, in css px. `sizes` are the labels' drawn sizes. Returns the panel's height, the crop's
 * box and, per label, its box, the ring around its target and the line between them.
 */
export function layoutFeature({ w, h, targets }, sizes, sides) {
  const on = (s) => sides.flatMap((x, i) => (x === s ? [i] : []));
  const column = (s) => Math.max(0, ...on(s).map((i) => sizes[i].w + LEAD));
  const row = (s) => Math.max(0, ...on(s).map((i) => sizes[i].h + LEAD));
  const left = column("left"), right = column("right"), top = row("top"), bottom = row("bottom");
  const scale = Math.min((WIDTH - EDGE * 2 - left - right) / w, MAX_CROP_HEIGHT / h, MAX_SCALE);
  const crop = { w: w * scale, h: h * scale };
  crop.x = (WIDTH - left - crop.w - right) / 2 + left;
  // Labels beside a short crop can need more height than the crop itself.
  const stack = Math.max(...["left", "right"].map((s) => on(s).reduce((sum, i) => sum + sizes[i].h + GAP, -GAP)));
  const middle = Math.max(crop.h, stack);
  crop.y = EDGE + top + (middle - crop.h) / 2;
  const height = EDGE * 2 + top + middle + bottom;

  const rings = targets.map((t) => {
    // Just outside the target, but never past the crop's edge by more than a hair.
    const out = t.control ? 0 : 5, y = crop.y + t.y * scale - out;
    // Beside other words on the same line, the ring comes in closer so it doesn't cut through them.
    const beside = Math.max(2, Math.min(out, (t.gap ?? Infinity) * scale - 3)), sideways = out ? beside : 0, x = crop.x + t.x * scale - sideways;
    return { x, y, w: t.w * scale + sideways * 2, h: t.h * scale + out * 2, radius: Math.min((t.radius ?? 0) * scale + out, (t.h * scale + out * 2) / 2) || 6, hidden: Boolean(t.control) };
  });
  const labels = [];
  for (const side of ["left", "right", "top", "bottom"]) {
    const ids = on(side), beside = side === "left" || side === "right";
    const centers = ids.map((i) => (beside ? rings[i].y + rings[i].h / 2 : rings[i].x + rings[i].w / 2));
    const at = beside
      ? spread(centers, ids.map((i) => sizes[i].h), GAP, EDGE, height - EDGE)
      : spread(centers, ids.map((i) => sizes[i].w), GAP * 2, EDGE, WIDTH - EDGE);
    ids.forEach((i, n) => {
      const s = sizes[i], r = rings[i], c = centers[n];
      if (beside) {
        const x = side === "left" ? crop.x - LEAD - s.w : crop.x + crop.w + LEAD;
        const from = [side === "left" ? x + s.w + 10 : x - 10, at[n] + s.h / 2];
        const bend = side === "left" ? crop.x - LEAD / 2 + 4 : crop.x + crop.w + LEAD / 2 - 4;
        const to = [side === "left" ? r.x : r.x + r.w, c];
        labels[i] = { side, x, y: at[n], ...s, line: Math.abs(from[1] - c) < 1 ? [from, to] : [from, [bend, from[1]], [bend, c], to] };
      } else {
        const y = side === "top" ? crop.y - LEAD - s.h : crop.y + crop.h + LEAD;
        const from = [at[n] + s.w / 2, side === "top" ? y + s.h + 8 : y - 8];
        const bend = side === "top" ? crop.y - LEAD / 2 + 4 : crop.y + crop.h + LEAD / 2 - 4;
        const to = [c, side === "top" ? r.y : r.y + r.h];
        // A pushed label still reaches its target with a straight line when it's above it.
        if (c > at[n] + 12 && c < at[n] + s.w - 12) from[0] = c;
        labels[i] = { side, x: at[n], y, ...s, line: Math.abs(from[0] - c) < 1 ? [from, to] : [from, [from[0], bend], [c, bend], to] };
      }
    });
  }
  return { width: WIDTH, height, scale, crop, rings, labels };
}

/** Things worth fixing that an image alone might not make obvious. */
export function featureWarnings(f, { scale, crop, labels }, shot, ink) {
  const out = [], at = `feature "${f.name}"`;
  if (scale < 0.8) out.push(`${at}: the focus is ${Math.round(shot.w)}x${Math.round(shot.h)}, so it's shrunk to ${Math.round(scale * 100)}% and its text will be hard to read. Focus on a smaller part, or set "viewport" narrower.`);
  else if (scale < 1 && labels.some((l) => l.side === "left") && labels.some((l) => l.side === "right")) out.push(`${at}: labels on both the left and the right squeeze the app to ${Math.round(scale * 100)}%. Point them at things near the same side, or keep one.`);
  else if (crop.w < WIDTH * 0.4 && crop.h > crop.w * 1.5) out.push(`${at} is tall and narrow, so the image is mostly empty. Focus on a smaller part, or set "height" to show just its top.`);
  if ((f.labels ?? []).length > MAX_LABELS) out.push(`${at} has ${f.labels.length} labels. Past ${MAX_LABELS} nobody reads them: keep the ones that explain the feature.`);
  labels.forEach((l, i) => { if (ink[i][l.side] > 5) out.push(`${at}: the line from "${f.labels[i].text}" runs over other parts of the app. Point it at something nearer the edge, try another "side", or focus on a smaller part.`); });
  for (const l of f.labels ?? []) if (l.text.length > MAX_LABEL_TEXT) out.push(`${at}: the label "${l.text}" is long. Aim for 2 to 5 words.`);
  return out;
}

// ---------------------------------------------------------------- drawing

const luminance = (rgb) => rgb.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** Colors for the labels and lines that can be seen on the panel: the app's own, moved lighter or darker if needed. */
export function featureColors(panel, text, accent) {
  const p = parseColor(panel), light = [245, 245, 247], ink = [24, 24, 27], dark = contrast(light, p) > contrast(ink, p);
  let t = parseColor(text);
  if (!t || contrast(t, p) < 7) t = dark ? light : ink;
  let a = parseColor(accent);
  if (!a) a = t;
  else for (let [h, s, l] = toHsl(a), n = 0; contrast(a, p) < 3.2 && n < 20; n++) a = fromHsl([h, s, (l = Math.max(0, Math.min(1, l + (dark ? 0.04 : -0.04))))]);
  return { panel: hex(p), text: hex(t), line: hex(a), border: dark ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.12)" };
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const css = (shot) => `${shot.fonts ?? ""}
  *{box-sizing:border-box;margin:0}
  body{background:transparent}
  .label{position:absolute;width:max-content;font:600 28px/1.2 ${shot.font.replace(/"/g, "'")},-apple-system,"Segoe UI",sans-serif;letter-spacing:-.01em;text-wrap:balance}`;

/** Draw the labels once to learn their sizes. */
export async function measureLabels(page, labels, sides, shot) {
  await page.setContent(`<style>${css(shot)}</style>${labels.map((l, i) => `<div class="label" style="max-width:${/left|right/.test(sides[i]) ? LABEL_MAX : 420}px">${esc(l.text)}</div>`).join("")}`);
  return page.evaluate(async () => {
    await Promise.all([...document.fonts].map((f) => f.load().catch(() => {})));
    return [...document.querySelectorAll(".label")].map((n) => {
      // The words, not the box: a wrapped label's box is as wide as allowed. +1 so rounding never wraps it again.
      const words = document.createRange();
      words.selectNodeContents(n);
      return { w: Math.ceil(words.getBoundingClientRect().width) + 1, h: Math.ceil(n.getBoundingClientRect().height) };
    });
  });
}

/**
 * Read the crop's pixels. The color to put around it: its own corners when they match (the page showing behind a
 * rounded card, or a part with no background), else the color behind the element. And how much each label's line
 * would run over, per side: the number of color changes on the way from the target to the crop's edge.
 */
export async function readCrop(page, src, { w, h, targets, behind }) {
  await page.setContent(`<img id="s" src="${src}">`, { waitUntil: "load" });
  const { corners, ink } = await page.evaluate(({ w, h, targets }) => {
    const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
    c.width = Math.round(w); c.height = Math.round(h);
    g.drawImage(document.getElementById("s"), 0, 0, c.width, c.height);
    const { data } = g.getImageData(0, 0, c.width, c.height);
    const at = (x, y) => { const i = (Math.min(c.height - 1, Math.max(0, Math.round(y))) * c.width + Math.min(c.width - 1, Math.max(0, Math.round(x)))) * 4; return [data[i], data[i + 1], data[i + 2]]; };
    const changes = (x, y, dx, dy) => {
      let n = 0, last = at(x, y);
      for (; x >= 0 && y >= 0 && x < c.width && y < c.height; x += dx, y += dy) {
        const now = at(x, y);
        if (now.reduce((s, v, i) => s + Math.abs(v - last[i]), 0) > 36) n++;
        last = now;
      }
      return n;
    };
    // Three lines next to each other: a line that just misses a word still touches it.
    const near = (f) => Math.max(...[-4, 0, 4].map(f));
    return {
      corners: [[1, 1], [c.width - 2, 1], [1, c.height - 2], [c.width - 2, c.height - 2]].map(([x, y]) => at(x, y)),
      ink: targets.map((t) => {
        const mx = t.x + t.w / 2, my = t.y + t.h / 2;
        return {
          left: near((o) => changes(t.x - 6, my + o, -1, 0)), right: near((o) => changes(t.x + t.w + 6, my + o, 1, 0)),
          top: near((o) => changes(mx + o, t.y - 6, 0, -1)), bottom: near((o) => changes(mx + o, t.y + t.h + 6, 0, 1)),
        };
      }),
    };
  }, { w, h, targets });
  const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 6);
  if (corners.every((c) => close(c, corners[0]))) return { color: hex(corners[0]), blends: true, ink };
  const around = parseColor(behind) ?? corners[0];
  return { color: hex(around), blends: corners.some((c) => close(c, around)), ink };
}

export function featureHtml(f, shot, layout, colors, src, blends) {
  const { crop, rings, labels, width, height } = layout;
  const path = (pts) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  // A crop with its own background all over (a photo, a colored panel) gets rounded corners like a card.
  const radius = shot.radii.some(Boolean) ? shot.radii.map((r) => `${r * layout.scale}px`).join(" ") : blends ? "0" : "12px";
  const end = (l) => l.line.at(-1);
  return `<style>${css(shot)}
    #stage{display:inline-block;padding:1px}
    .panel{position:relative;width:${width}px;height:${Math.round(height)}px;background:${colors.panel};border-radius:16px;box-shadow:0 0 0 1px ${colors.border};overflow:hidden}
    .crop{position:absolute;left:${crop.x}px;top:${crop.y}px;width:${crop.w}px;height:${crop.h}px;border-radius:${radius}${shot.cut ? ";mask-image:linear-gradient(#000 calc(100% - 90px),transparent)" : ""}}
    svg{position:absolute;inset:0}
    .label{color:${colors.text}}
  </style><div id="stage"><div class="panel"><img class="crop" src="${src}">
    <svg width="${width}" height="${Math.round(height)}" fill="none" stroke="${colors.line}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">
      ${rings.filter((r) => !r.hidden).map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${r.radius}"/>`).join("")}
      ${labels.map((l, i) => `<path d="${path(l.line)}"/>${rings[i].hidden ? `<circle cx="${end(l)[0]}" cy="${end(l)[1]}" r="6.5" fill="${colors.line}" stroke="${colors.panel}" stroke-width="3"/>` : ""}`).join("")}
    </svg>
    ${labels.map((l, i) => `<div class="label" style="left:${l.x}px;top:${l.y}px;width:${l.w}px;${l.side === "left" ? "text-align:right" : ""}">${esc(f.labels[i].text)}</div>`).join("")}
  </div></div>`;
}

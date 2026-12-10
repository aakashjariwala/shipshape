// Colors for framed screenshots and diagrams, taken from the app itself so every repo
// doesn't get the same backdrop. Pure functions; capture.mjs and diagram.mjs use them.

export function parseColor(input) {
  if (Array.isArray(input)) return input.slice(0, 3).map((n) => Math.round(n));
  const s = String(input ?? "").trim();
  let m = s.match(/^#([0-9a-f]{3})$/i);
  if (m) return [...m[1]].map((c) => parseInt(c + c, 16));
  m = s.match(/^#([0-9a-f]{6})$/i);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = s.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
  if (m) return [m[1], m[2], m[3]].map(Number);
  return null;
}

export const hex = ([r, g, b]) => "#" + [r, g, b].map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0")).join("");

export function toHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export function fromHsl([h, s, l]) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
}

export const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

// Backdrop for the hero and social card: a deep shade of the app's color, with a soft lift at the top.
// No accent → a neutral charcoal.
export function backdrop(accent) {
  const rgb = parseColor(accent);
  if (!rgb) return { base: "#111113", css: "radial-gradient(120% 90% at 50% 0%, #1c1c1f 0%, #111113 60%, #0c0c0e 100%)" };
  const [h, s] = toHsl(rgb);
  const sat = Math.min(s, 0.55);
  const top = hex(fromHsl([h, sat, 0.17]));
  const base = hex(fromHsl([h, sat, 0.1]));
  const edge = hex(fromHsl([h, sat, 0.065]));
  return { base, css: `radial-gradient(120% 90% at 50% 0%, ${top} 0%, ${base} 60%, ${edge} 100%)` };
}

// Browser-window chrome that matches the app: light chrome around light apps.
export function chrome(scheme) {
  return scheme === "light"
    ? { win: "#ffffff", bar: "#f4f4f5", line: "rgba(0,0,0,.09)", url: "#e8e8eb", urlText: "#62626b" }
    : { win: "#18181b", bar: "#1f1f23", line: "rgba(255,255,255,.08)", url: "#2a2a2f", urlText: "#a1a1aa" };
}

// Picks an app's accent from a histogram of its pixels: the most common saturated, mid-light hue.
// `pixels` is a flat RGBA array (as from canvas getImageData). Returns a hex color, or null for
// apps that are all grays.
export function accentFromPixels(pixels) {
  const buckets = new Map();
  let counted = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 200) continue;
    counted++;
    const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const [h, s, l] = toHsl(rgb);
    if (s < 0.35 || l < 0.22 || l > 0.78) continue;
    const key = Math.round(h / 12) % 30;
    const b = buckets.get(key) ?? { n: 0, sum: [0, 0, 0] };
    b.n++;
    b.sum = b.sum.map((v, j) => v + rgb[j]);
    buckets.set(key, b);
  }
  let best = null;
  for (const b of buckets.values()) if (!best || b.n > best.n) best = b;
  // Under ~0.4% of the screen is noise (an avatar, one icon), not the app's color.
  if (!best || best.n < counted * 0.004) return null;
  return hex(best.sum.map((v) => v / best.n));
}

// Picks an app's accent from the colors its own UI uses: [cssColor, weight] pairs read from the page
// (button backgrounds count most, then nav bars, then link and heading text). Brand colors live there;
// a map or a photo, which fools the pixel count, doesn't. Returns a hex color, or null.
export function accentFromColors(pairs) {
  const buckets = new Map();
  for (const [c, w] of pairs) {
    const rgb = parseColor(c);
    if (!rgb || /rgba\([^)]*,\s*0(\.0+)?\s*\)/.test(c)) continue; // transparent
    const [h, s, l] = toHsl(rgb);
    if (s < 0.3 || l < 0.2 || l > 0.8) continue;
    const key = Math.round(h / 12) % 30;
    const b = buckets.get(key) ?? { w: 0, sum: [0, 0, 0] };
    b.w += w;
    b.sum = b.sum.map((v, j) => v + rgb[j] * w);
    buckets.set(key, b);
  }
  let best = null;
  for (const b of buckets.values()) if (!best || b.w > best.w) best = b;
  if (!best || best.w < 3) return null;
  return hex(best.sum.map((v) => v / best.w));
}

// Mermaid theme for a diagram drawn as an image: GitHub's own page colors, the app's accent on the
// arrows and box borders, rounded boxes. mode is "light" or "dark".
export function diagramTheme(accent, mode) {
  const a = parseColor(accent) ?? (mode === "dark" ? [139, 148, 158] : [87, 96, 106]);
  const dark = mode === "dark";
  const page = dark ? [13, 17, 23] : [255, 255, 255];
  const [h, s] = toHsl(a);
  // Keep the accent readable on the page: lighter on dark, deeper on light.
  const line = hex(fromHsl([h, Math.min(s, 0.7), dark ? 0.66 : 0.42]));
  return {
    page: hex(page),
    line,
    themeVariables: {
      background: hex(page),
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif',
      fontSize: "16px",
      primaryColor: dark ? "#161b22" : "#f6f8fa",
      primaryTextColor: dark ? "#e6edf3" : "#1f2328",
      primaryBorderColor: hex(mix(parseColor(line), page, 0.35)),
      secondaryColor: dark ? "#161b22" : "#f6f8fa",
      tertiaryColor: dark ? "#161b22" : "#f6f8fa",
      lineColor: line,
      textColor: dark ? "#e6edf3" : "#1f2328",
      edgeLabelBackground: hex(page),
      clusterBkg: dark ? "#0d1117" : "#ffffff",
      clusterBorder: dark ? "#30363d" : "#d0d7de",
    },
  };
}

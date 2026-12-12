import { test } from "node:test";
import assert from "node:assert/strict";
import { filmChecks } from "./film-checks.mjs";
import { animatedWebp } from "./webp.mjs";

// A film with nothing wrong: two headlines, each with a cutout under it, that loops.
const head = (id, text, o = 1, box = [140, 90, 900, 150]) => ({ id, text, o, box });
const piece = (name, o = 1, box = [140, 400, 1200, 400], blur = 0.8) => ({ name, o, box, blur });
const good = (edit = () => {}) => {
  const s = Array.from({ length: 101 }, (_, i) => {
    const t = i / 10, one = t < 5 || t === 10;
    return { t, pic: [t === 10 ? 0 : (i * 20) % 250, 9], ink: 0.2, heads: [one ? head("h1", "Say something.") : head("h2", "Everyone sees it.")], pieces: [piece(one ? "box" : "feed")] };
  });
  s.forEach(edit);
  return filmChecks(s, 10);
};

test("a clean film has no warnings", () => assert.deepEqual(good(), []));
test("a loop that jumps", () => assert.match(good((s) => { if (s.t === 10) s.pic = [90, 9]; }).join(), /loop will jump/));
test("a first frame with no headline", () => assert.match(good((s) => { if (s.t === 0) s.heads = []; }).join(), /first frame has no headline/));
test("an empty moment between shots, but not a single thin frame", () => {
  assert.match(good((s) => { if (s.t >= 5 && s.t <= 5.4) s.ink = 0.001; }).join(), /Almost nothing on screen 5\.0s–5\.4s/);
  assert.deepEqual(good((s) => { if (s.t === 5) s.ink = 0.001; }), []);
});
test("a hold that's too long", () => assert.match(good((s) => { if (s.t >= 6 && s.t <= 9) s.pic = [40 + (Math.round(s.t * 10) % 3), 9]; }).join(), /Nothing moves/));
test("a headline over a cutout, once per pair", () => {
  const w = good((s) => { if (s.t > 2 && s.t < 3) s.pieces.push(piece("feed", 1, [140, 100, 900, 400])); });
  assert.equal(w.length, 1);
  assert.match(w[0], /"Say something\." overlaps the feed cutout at 2\.1s–2\.9s/);
});
test("a cutout fading out under a headline is fine", () => assert.deepEqual(good((s) => { if (s.t === 2) s.pieces.push(piece("feed", 0.1, [140, 100, 900, 400])); }), []));
test("two headlines at once", () => assert.match(good((s) => { if (s.t === 5) s.heads.push(head("h1", "Say something.")); }).join(), /"Everyone sees it\." overlaps "Say something\."/));
test("a headline off the frame", () => assert.match(good((s) => { if (s.t > 5 && s.t < 10) s.heads = [head("h2", "Everyone sees it.", 1, [140, 90, 1900, 150])]; }).join(), /runs off the frame/));
test("a headline nobody has time to read", () => assert.match(good((s) => { if (s.t > 5.6 && s.t < 10) s.heads = []; }).join(), /"Everyone sees it\." is fully readable for only 0\.7s/));
test("a cutout blown up past its capture size", () => assert.match(good((s) => { s.pieces[0].blur = 1.6; }).join(), /box cutout is shown 1\.6x larger/));
test("a loop that's off by a level or two is fine", () => assert.deepEqual(good((s) => { if (s.t === 10) s.pic = [2, 10]; }), []));
test("a headline whose lines collapsed onto each other, but not tight line spacing", () => {
  const lines = (dy) => good((s) => { s.heads[0].words = [[140, 90, 300, 150], [140, 90 + dy, 260, 150]]; });
  assert.match(lines(20).join(), /sit on top of each other/);
  assert.deepEqual(lines(130), []);
});
test("a cutout that stops just short of the edge, but not one that runs off", () => {
  const bottom = (h) => good((s) => { if (s.t > 5 && s.t < 8) s.pieces = [piece("feed", 1, [140, 400, 1200, h])]; });
  assert.match(bottom(669).join(), /feed cutout stops just short/);
  assert.deepEqual(bottom(800), []);
});
test("length", () => assert.match(filmChecks([{ t: 0, pic: [0], ink: 1, heads: [head("a", "Hi", 1)], pieces: [] }], 25).join(), /25\.0s\. Aim for/));

// Not a real picture, just the container around one.
const still = (byte, n = 5) => { const body = Buffer.alloc(n, byte), pad = Buffer.alloc(n % 2), h = Buffer.alloc(20); h.write("RIFF", 0); h.writeUInt32LE(12 + n + pad.length, 4); h.write("WEBPVP8 ", 8); h.writeUInt32LE(n, 16); return Buffer.concat([h, body, pad]); };
function chunks(f) { const out = []; for (let i = 12; i < f.length; ) { const size = f.readUInt32LE(i + 4); out.push({ id: f.toString("latin1", i, i + 4), body: f.subarray(i + 8, i + 8 + size) }); i += 8 + size + (size % 2); } return out; }

test("animated WebP: size, loop, timing and whole frames", () => {
  const f = animatedWebp([still(1), still(2), still(3)], { width: 1120, height: 630, fps: 30 }), c = chunks(f);
  assert.equal(f.readUInt32LE(4), f.length - 8);
  assert.deepEqual(c.map((x) => x.id), ["VP8X", "ANIM", "ANMF", "ANMF", "ANMF"]);
  assert.equal(c[0].body[0] & 2, 2);
  assert.equal(c[0].body.readUIntLE(4, 3) + 1, 1120);
  assert.equal(c[0].body.readUIntLE(7, 3) + 1, 630);
  assert.equal(c[1].body.readUInt16LE(4), 0);
  assert.equal(c.slice(2).reduce((n, x) => n + x.body.readUIntLE(12, 3), 0), 100);
  assert.equal(c[2].body.toString("latin1", 16, 20), "VP8 ");
});
test("animated WebP: frames that don't change are stored once", () => {
  const c = chunks(animatedWebp([still(1), still(1), still(1), still(2)], { width: 8, height: 8, fps: 10 })).filter((x) => x.id === "ANMF");
  assert.deepEqual(c.map((x) => x.body.readUIntLE(12, 3)), [300, 100]);
});
test("animated WebP: refuses something that isn't WebP", () => assert.throws(() => animatedWebp([Buffer.from("GIF89a, not webp")], { width: 8, height: 8, fps: 10 }), /not a WebP/));

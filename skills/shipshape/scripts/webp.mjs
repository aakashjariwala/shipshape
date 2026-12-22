// Writes an animated WebP from still WebP frames, so a README film needs no extra tools.
// Every frame is stored whole: encoders that reuse parts of earlier frames leave visible blocks in dark areas.

const u24 = (n) => Buffer.from([n & 255, (n >> 8) & 255, (n >> 16) & 255]);
const chunk = (id, body) => {
  const head = Buffer.alloc(8);
  head.write(id, 0, "latin1");
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body, Buffer.alloc(body.length % 2)]);
};

/** The image chunks (VP8, VP8L, ALPH) of a still WebP file. */
function imageChunks(file) {
  if (file.toString("latin1", 0, 4) !== "RIFF" || file.toString("latin1", 8, 12) !== "WEBP") throw new Error("not a WebP frame");
  const out = [];
  for (let i = 12; i + 8 <= file.length; ) {
    const id = file.toString("latin1", i, i + 4), size = file.readUInt32LE(i + 4);
    if (id === "VP8 " || id === "VP8L" || id === "ALPH") out.push(chunk(id, file.subarray(i + 8, i + 8 + size)));
    i += 8 + size + (size % 2);
  }
  if (!out.length) throw new Error("WebP frame has no image data");
  return Buffer.concat(out);
}

/** frames: still WebP files (Buffers), all width x height. Loops forever. Identical neighbors become one longer frame. */
export function animatedWebp(frames, { width, height, fps }) {
  if (!frames.length) throw new Error("no frames");
  const runs = [];
  frames.forEach((f, i) => {
    const ms = Math.round(((i + 1) * 1000) / fps) - Math.round((i * 1000) / fps);
    if (runs.length && runs.at(-1).f.equals(f)) runs.at(-1).ms += ms;
    else runs.push({ f, ms });
  });
  const size = Buffer.concat([u24(width - 1), u24(height - 1)]);
  const vp8x = chunk("VP8X", Buffer.concat([Buffer.from([0x02, 0, 0, 0]), size])); // 0x02: animated
  const anim = chunk("ANIM", Buffer.from([0, 0, 0, 255, 0, 0])); // black background, loop forever
  const anmf = runs.map(({ f, ms }) => chunk("ANMF", Buffer.concat([u24(0), u24(0), size, u24(ms), Buffer.from([0x02]), imageChunks(f)]))); // 0x02: replace, don't blend
  const body = Buffer.concat([Buffer.from("WEBP"), vp8x, anim, ...anmf]);
  const head = Buffer.alloc(8);
  head.write("RIFF", 0, "latin1");
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

/**
 * The still WebP showing at each whole second of an animated one, up to `max`. Null when a frame covers
 * only part of the picture, as other encoders write them: those need a real decoder to put together.
 */
export function webpStills(file, max) {
  const u24At = (i) => file.readUIntLE(i, 3);
  let canvas = null, end = 0;
  const frames = [];
  for (let i = 12; i + 8 <= file.length; ) {
    const id = file.toString("latin1", i, i + 4), size = file.readUInt32LE(i + 4), at = i + 8;
    if (id === "VP8X") canvas = [u24At(at + 4), u24At(at + 7)];
    if (id === "ANMF") {
      if (!canvas || u24At(at) || u24At(at + 3) || u24At(at + 6) !== canvas[0] || u24At(at + 9) !== canvas[1]) return null;
      end += u24At(at + 12);
      frames.push({ end, body: file.subarray(at + 16, at + size), size: file.subarray(at + 6, at + 12) });
    }
    i = at + size + (size % 2);
  }
  const out = [];
  for (let s = 0; s < max && s * 1000 < end; s++) {
    const { body, size } = frames.find((f) => f.end > s * 1000);
    const image = imageChunks(Buffer.concat([Buffer.from("RIFF\0\0\0\0WEBP", "latin1"), body]));
    // A still with transparency needs the extended header; 0x10 says it has alpha.
    const alpha = image.toString("latin1", 0, 4) === "ALPH" ? chunk("VP8X", Buffer.concat([Buffer.from([0x10, 0, 0, 0]), size])) : Buffer.alloc(0);
    const still = Buffer.concat([Buffer.from("WEBP"), alpha, image]);
    out.push(chunk("RIFF", still));
  }
  return out.length ? out : null;
}

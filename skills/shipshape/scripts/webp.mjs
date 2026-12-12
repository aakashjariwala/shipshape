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

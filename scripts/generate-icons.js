// Draws the toolbar icons. Run `npm run icons` after changing the design and commit the PNGs.
import { mkdir, writeFile } from "node:fs/promises";
import { crc32, deflateSync } from "node:zlib";

const SAMPLES = 8;
const CENTER = 64; // geometry uses a 128-unit square

const THEMES = {
  "": { arrow: "#FF3B30", shadow: "#D92D20", bodyTop: "#2F3A4A", bodyBottom: "#1F2A3A", play: "#FFFFFF" },
  _off: { arrow: "#F4ABA6", shadow: "#DE8E88", bodyTop: "#7A818B", bodyBottom: "#646B75", play: "#FFFFFF" },
};

// `play` is the triangle's [left, right, half height]. Small sizes get thicker arrows, no
// shadow and, at 16 px, edges on whole pixels (8 units each).
const LARGE = { halfWidth: 40, halfHeight: 27, corner: 9, play: [-11, 16, 16], radius: 50, stroke: 12, head: 15, shadow: 3 };
const SHAPES = {
  128: LARGE,
  48: { ...LARGE, stroke: 13, head: 16 },
  32: { ...LARGE, halfHeight: 28, play: [-12, 16, 16], stroke: 14, head: 17, shadow: 0 },
  16: { ...LARGE, halfHeight: 24, corner: 6, play: [-8, 16, 16], stroke: 16, head: 20, shadow: 0 },
};

// Clockwise angles in degrees from 12 o'clock; the lower arrow is the same turned by 180.
const TAIL = -78;
const HEAD_BASE = 36;
const HEAD_LENGTH = 25;

const rgb = (hex) => [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
const polar = (degrees, radius) => {
  const angle = (degrees * Math.PI) / 180;
  return [radius * Math.sin(angle), -radius * Math.cos(angle)];
};

function isInPolygon(x, y, points) {
  let inside = false;
  points.forEach(([x1, y1], index) => {
    const [x2, y2] = points.at(index - 1);
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) inside = !inside;
  });
  return inside;
}

function isInArrow(x, y, { radius, stroke, head }) {
  const angle = (Math.atan2(x, -y) * 180) / Math.PI;
  const isOnArc =
    angle >= TAIL && angle <= HEAD_BASE + 1 && Math.abs(Math.hypot(x, y) - radius) <= stroke / 2;
  const [tailX, tailY] = polar(TAIL, radius);
  const [baseX, baseY] = polar(HEAD_BASE, radius);
  const [forwardX, forwardY] = polar(HEAD_BASE + 90, HEAD_LENGTH);
  return (
    isOnArc ||
    Math.hypot(x - tailX, y - tailY) <= stroke / 2 ||
    isInPolygon(x, y, [
      polar(HEAD_BASE, radius - head),
      polar(HEAD_BASE, radius + head),
      [baseX + forwardX, baseY + forwardY],
    ])
  );
}

const isInArrows = (x, y, shape) => isInArrow(x, y, shape) || isInArrow(-x, -y, shape);

function isInBody(x, y, { halfWidth, halfHeight, corner }) {
  const dx = Math.max(Math.abs(x) - halfWidth + corner, 0);
  const dy = Math.max(Math.abs(y) - halfHeight + corner, 0);
  return Math.hypot(dx, dy) <= corner;
}

function colorAt(x, y, shape, theme) {
  if (isInArrows(x, y, shape)) return rgb(theme.arrow);
  if (shape.shadow > 0 && isInArrows(x, y - shape.shadow, shape)) return rgb(theme.shadow);
  const { play: [left, right, half], halfHeight } = shape;
  if (isInPolygon(x, y, [[left, -half], [left, half], [right, 0]])) return rgb(theme.play);
  if (!isInBody(x, y, shape)) return null;
  const mix = (y + halfHeight) / (2 * halfHeight);
  const bottom = rgb(theme.bodyBottom);
  return rgb(theme.bodyTop).map((value, index) => value + (bottom[index] - value) * mix);
}

function render(size, theme) {
  const shape = SHAPES[size];
  const pixels = Buffer.alloc(size * size * 4);
  const toUnit = (pixel, sample) => ((pixel + (sample + 0.5) / SAMPLES) * 128) / size - CENTER;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const sum = [0, 0, 0];
      let covered = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const color = colorAt(toUnit(px, sx), toUnit(py, sy), shape, theme);
          if (color === null) continue;
          covered++;
          color.forEach((value, index) => (sum[index] += value));
        }
      }
      if (covered === 0) continue;
      const alpha = (covered / SAMPLES ** 2) * 255;
      pixels.set([...sum.map((value) => Math.round(value / covered)), Math.round(alpha)], (py * size + px) * 4);
    }
  }
  return pixels;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const result = Buffer.alloc(body.length + 8);
  result.writeUInt32BE(data.length, 0);
  body.copy(result, 4);
  result.writeUInt32BE(crc32(body), body.length + 4);
  return result;
}

function encodePng(size, pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA
  const rows = Buffer.alloc(size * (size * 4 + 1)); // each row starts with filter type 0
  for (let y = 0; y < size; y++) pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const outdir = new URL("../assets/icons/", import.meta.url);
await mkdir(outdir, { recursive: true });
for (const [suffix, theme] of Object.entries(THEMES)) {
  for (const size of Object.keys(SHAPES).map(Number)) {
    await writeFile(new URL(`icon${size}${suffix}.png`, outdir), encodePng(size, render(size, theme)));
  }
}
console.log("Wrote assets/icons");

// Draws the toolbar icons from assets/icon.svg. Run `npm run icons` after changing the drawing
// and commit the PNGs.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { crc32, deflateSync } from "node:zlib";
import { renderIcon, variant } from "./render-icon.js";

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

const svg = await readFile(new URL("../assets/icon.svg", import.meta.url), "utf8");
const outdir = new URL("../assets/icons/", import.meta.url);
await mkdir(outdir, { recursive: true });
for (const size of [16, 32, 48, 128]) {
  for (const [suffix, isOff] of [["", false], ["_off", true]]) {
    const pixels = renderIcon(variant(svg, size, isOff), size);
    await writeFile(new URL(`icon${size}${suffix}.png`, outdir), encodePng(size, pixels));
  }
}
console.log("Wrote assets/icons");

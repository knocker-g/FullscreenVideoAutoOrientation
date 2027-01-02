import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";

/** Returns pixel(x, y) => [r, g, b, a] for an unfiltered 8-bit RGBA PNG. */
export async function readIcon(url, size) {
  const png = await readFile(url);
  assert.equal(png.toString("latin1", 0, 8), "\x89PNG\r\n\x1a\n");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [size, size]);
  assert.deepEqual([...png.subarray(24, 26)], [8, 6], "8-bit RGBA");
  const data = [];
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) {
    if (png.toString("latin1", at + 4, at + 8) === "IDAT") {
      data.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
    }
  }
  const rows = inflateSync(Buffer.concat(data));
  const stride = size * 4 + 1;
  for (let y = 0; y < size; y++) assert.equal(rows[y * stride], 0, "row filter");
  return (x, y) => [...rows.subarray(y * stride + 1 + x * 4, y * stride + 5 + x * 4)];
}

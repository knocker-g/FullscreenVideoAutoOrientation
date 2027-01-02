import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { renderIcon, variant } from "../scripts/render-icon.js";
import { readIcon } from "./read-icon.js";

const SIZES = [16, 32, 48, 128];
const BACKGROUND = [0x05, 0x0d, 0x26];
const STATES = [
  { state: "on", suffix: "", arrow: [0xff, 0x41, 0x38], play: [0xff, 0xff, 0xff] },
  { state: "off", suffix: "_off", arrow: [0xa3, 0x92, 0x99], play: [0xbe, 0xc5, 0xd0] },
];
const source = new URL("../assets/icons/", import.meta.url);
const dist = new URL("../dist/chromium/icons/", import.meta.url);
const svg = await readFile(new URL("../assets/icon.svg", import.meta.url), "utf8");

function contrast(first, second) {
  const luminance = (rgb) => {
    const [r, g, b] = rgb.map((value) => {
      const part = value / 255;
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [dark, light] = [luminance(first), luminance(second)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

for (const size of SIZES) {
  for (const { state, suffix, arrow, play } of STATES) {
    const name = `icon${size}${suffix}.png`;

    test(`${name} is the current drawing, copied unchanged to the output`, async () => {
      assert.deepEqual(await readFile(new URL(name, dist)), await readFile(new URL(name, source)));
      const pixel = await readIcon(new URL(name, source), size);
      const actual = Array.from({ length: size * size }, (_, at) => pixel(at % size, Math.floor(at / size)));
      assert.ok(renderIcon(variant(svg, size, state === "off"), size).equals(Buffer.from(actual.flat())), "run npm run icons");
    });

    test(`${name} has unbroken arrows, a clear play mark and only the ${state} colours`, async () => {
      const pixel = await readIcon(new URL(name, dist), size);
      // Share of the arrow colour in the strongest pixel across the arrow at this angle.
      const strength = (degrees) =>
        Math.max(
          ...[42, 44, 46, 48, 50].map((radius) => {
            const angle = (degrees * Math.PI) / 180;
            const [x, y] = [64 + radius * Math.sin(angle), 64 - radius * Math.cos(angle)];
            const [red] = pixel(Math.floor((x * size) / 128), Math.floor((y * size) / 128));
            return (red - BACKGROUND[0]) / (arrow[0] - BACKGROUND[0]);
          }),
        );
      for (let degrees = -76; degrees <= 50; degrees += 2) {
        for (const at of [degrees, degrees + 180]) assert.ok(strength(at) > 0.6, `arrow is broken at ${at} degrees`);
      }
      for (const at of [78, 258]) assert.ok(strength(at) < 0.4, `the arrows touch at ${at} degrees`);

      const all = Array.from({ length: size * size }, (_, at) => pixel(at % size, Math.floor(at / size)));
      // The drawn mark covers about 6% of the icon. Blended edge pixels count in part.
      const markArea = all.reduce((sum, [, , blue], at) => {
        const [x, y] = [at % size, Math.floor(at / size)].map((value) => ((value + 0.5) * 128) / size - 64);
        return Math.hypot(x, y) > 32 ? sum : sum + (blue - BACKGROUND[2]) / (play[2] - BACKGROUND[2]);
      }, 0);
      assert.ok(Math.abs(markArea / all.length - 0.06) < 0.01, `play mark covers ${markArea / all.length}`);
      const has = (color) => all.some((value) => value.join() === [...color, 255].join());
      const other = STATES.find((entry) => entry.state !== state);
      assert.deepEqual([play, other.arrow, other.play].map(has), [true, false, false]);
    });
  }
}

test("arrows and play mark stand out from the background in both states", () => {
  for (const { arrow, play } of STATES) {
    for (const color of [arrow, play]) assert.ok(contrast(color, BACKGROUND) >= 4.5);
  }
});

test("the drawing is refused if it uses something that would be drawn wrongly", () => {
  for (const [from, to] of [
    ["rotate(180 64 64)", "scale(2)"],
    ["A46 46", "A46 40"],
    ["Q49 39 55 42", "C49 39 50 40 55 42"],
    ['stroke-linecap="round"', 'stroke-linecap="butt"'],
    ["#050D26", "navy"],
    ["<rect ", "<circle "],
    ["0 0 128 128", "0 0 64 64"],
  ]) {
    assert.ok(svg.includes(from), from);
    assert.throws(() => renderIcon(svg.replace(from, to), 16), /unsupported|unexpected/, to);
  }
});

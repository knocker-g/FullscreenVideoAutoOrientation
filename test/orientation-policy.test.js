import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeContainFit,
  computeOrientationAreas,
  decideOrientation,
} from "../src/core/orientation-policy.js";

const INVALID = [0, -1, NaN, Infinity, -Infinity, undefined, null, "1080", 1080n];

function assertClose(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= Math.abs(expected) * 1e-12, `${actual} is not close to ${expected}`);
}

test("contain fit keeps the aspect ratio inside the box", () => {
  const portrait = computeContainFit(1920, 1080, 1080, 2400);
  assertClose(portrait.width, 1080);
  assertClose(portrait.height, 607.5);
  assertClose(portrait.area, 656100);
  const landscape = computeContainFit(1920, 1080, 2400, 1080);
  assertClose(landscape.width, 1920);
  assertClose(landscape.height, 1080);
  assertClose(landscape.area, 2073600);
});

test("orientation areas are independent of how the screen is reported", () => {
  for (const screen of [[1080, 2400], [2400, 1080]]) {
    const areas = computeOrientationAreas(1920, 1080, ...screen);
    assert.equal(areas.shortSide, 1080);
    assert.equal(areas.longSide, 2400);
    assertClose(areas.portraitArea, 656100);
    assertClose(areas.landscapeArea, 2073600);
    assertClose(areas.landscapeToPortraitRatio, 256 / 81);
    assertClose(areas.portraitToLandscapeRatio, 81 / 256);
  }
});

test("rotating the video swaps the areas and a square video has equal ones", () => {
  const rotated = computeOrientationAreas(1080, 1920, 1080, 2400);
  assertClose(rotated.portraitArea, 2073600);
  assertClose(rotated.landscapeArea, 656100);
  const square = computeOrientationAreas(1000, 1000, 1080, 2400);
  assertClose(square.portraitArea, 1166400);
  assertClose(square.landscapeArea, 1166400);
});

const threshold = Math.sqrt(1.1);
for (const [name, video, screen, expected] of [
  ["16:9", [1920, 1080], [1080, 2400], "landscape"],
  ["16:9 at a smaller size", [640, 360], [1080, 2400], "landscape"],
  ["9:16", [1080, 1920], [1080, 2400], "portrait"],
  ["9:16 at a smaller size", [360, 640], [1080, 2400], "portrait"],
  ["1:1", [1000, 1000], [1080, 2400], null],
  ["4:3", [1440, 1080], [1080, 2400], "landscape"],
  ["3:4", [1080, 1440], [1080, 2400], "portrait"],
  ["ultrawide 32:9", [3840, 1080], [1080, 2400], "landscape"],
  ["16:9 on a 3:4 display", [1920, 1080], [1536, 2048], "landscape"],
  ["16:9 on a square display", [1920, 1080], [1000, 1000], null],
  // A wide video that is almost as large in portrait: the display limits the gain to 1.05^2 or 1.04^2.
  ["16:9 on a 1000x1050 display", [1920, 1080], [1000, 1050], "landscape"],
  ["16:9 on a 1000x1040 display", [1920, 1080], [1000, 1040], null],
  ["9.9% gain", [Math.sqrt(1.099), 1], [1080, 2400], null],
  ["just below 10%", [1.0488, 1], [1080, 2400], null],
  ["exactly 10%", [threshold, 1], [1080, 2400], "landscape"],
  ["just above 10%", [1.04882, 1], [1080, 2400], "landscape"],
  ["9.9% gain in portrait", [1, Math.sqrt(1.099)], [1080, 2400], null],
  ["just below 10% in portrait", [1, 1.0488], [1080, 2400], null],
  ["exactly 10% in portrait", [1, threshold], [1080, 2400], "portrait"],
  ["just above 10% in portrait", [1, 1.04882], [1080, 2400], "portrait"],
]) {
  test(`decision: ${name}`, () => {
    assert.equal(decideOrientation(...video, ...screen), expected);
    assert.equal(decideOrientation(...video, ...screen.toReversed()), expected);
  });
}

test("a custom threshold is inclusive", () => {
  // 2:1 video: the areas differ by exactly a factor of four.
  assert.equal(decideOrientation(2, 1, 1000, 4000, 4), "landscape");
  assert.equal(decideOrientation(2, 1, 1000, 4000, 4.01), null);
});

test("invalid dimensions give null without throwing", () => {
  const valid = [1920, 1080, 1080, 2400];
  for (const compute of [computeContainFit, computeOrientationAreas, decideOrientation]) {
    for (const index of valid.keys()) {
      for (const value of INVALID) {
        assert.equal(compute(...valid.with(index, value)), null, `${compute.name} ${index} ${value}`);
      }
    }
    // Finite input whose area overflows.
    assert.equal(compute(1e200, 1e200, 1e200, 1e200), null);
  }
});

test("a threshold that is not finite and above 1 gives null", () => {
  for (const value of [1, 0.5, 0, -2, NaN, Infinity, null, "1.1", 2n]) {
    assert.equal(decideOrientation(1920, 1080, 1080, 2400, value), null, String(value));
  }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { computeIntersectionArea, selectPrimaryVideo } from "../src/core/video-selection.js";

const rect = (left, top, right, bottom) => ({ left, top, right, bottom });
const screen = rect(0, 0, 1000, 1000);
const candidate = (id, overrides) => ({
  id,
  paused: false,
  ended: false,
  visibleArea: 100,
  videoWidth: 1920,
  videoHeight: 1080,
  ...overrides,
});
const selectedId = (...candidates) => selectPrimaryVideo(candidates)?.id ?? null;

for (const [name, video, expected] of [
  ["fully inside", rect(100, 100, 300, 200), 20000],
  ["partly outside", rect(800, 800, 1200, 1100), 40000],
  ["covering", rect(-100, -100, 1100, 1100), 1000000],
  ["touching an edge", rect(1000, 0, 1200, 1000), 0],
  ["touching a corner", rect(1000, 1000, 1200, 1200), 0],
  ["outside on one axis", rect(1100, 0, 1200, 1000), 0],
  ["outside on both axes", rect(1100, 1100, 1200, 1200), 0],
  ["zero size", rect(500, 500, 500, 500), 0],
]) {
  test(`intersection area: ${name}`, () => {
    assert.equal(computeIntersectionArea(video, screen), expected);
    assert.equal(computeIntersectionArea(screen, video), expected);
  });
}

test("selects a single video, playing or paused", () => {
  assert.equal(selectedId(candidate("a")), "a");
  assert.equal(selectedId(candidate("a", { paused: true })), "a");
});

test("selects the largest of several playing videos", () => {
  assert.equal(
    selectedId(candidate("a"), candidate("b", { visibleArea: 300 }), candidate("c", { visibleArea: 200 })),
    "b",
  );
});

test("prefers a tiny playing video to a large paused one", () => {
  assert.equal(
    selectedId(candidate("paused", { paused: true, visibleArea: 1e6 }), candidate("playing", { visibleArea: 1 })),
    "playing",
  );
});

test("selects the largest video when none is playing", () => {
  assert.equal(
    selectedId(candidate("a", { paused: true }), candidate("b", { paused: true, visibleArea: 200 })),
    "b",
  );
});

test("does not count an ended video as playing", () => {
  const ended = candidate("ended", { ended: true, visibleArea: 1e6 });
  assert.equal(selectedId(ended, candidate("playing")), "playing");
  assert.equal(selectedId(ended, candidate("paused", { paused: true })), "ended");
});

test("keeps the first video when areas are equal", () => {
  assert.equal(selectedId(candidate("a"), candidate("b")), "a");
  assert.equal(selectedId(candidate("b", { paused: true }), candidate("a", { paused: true })), "b");
});

test("ignores invalid candidates, even when they are playing", () => {
  const paused = candidate("paused", { paused: true });
  for (const key of ["visibleArea", "videoWidth", "videoHeight"]) {
    for (const value of [0, -1, NaN, Infinity, undefined, "100"]) {
      const invalid = candidate("invalid", { [key]: value });
      assert.equal(selectedId(invalid, paused), "paused", `${key}: ${value}`);
      assert.equal(selectPrimaryVideo([invalid]), null, `${key}: ${value}`);
    }
  }
});

test("returns null without candidates", () => {
  assert.equal(selectPrimaryVideo([]), null);
});

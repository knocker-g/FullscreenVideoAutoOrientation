import assert from "node:assert/strict";
import { test } from "node:test";
import { snapshotVideos } from "../src/chromium/video-snapshot.js";
import { decideOrientation } from "../src/core/orientation-policy.js";
import { selectPrimaryVideo } from "../src/core/video-selection.js";

// Fake elements: these tests cover the mapping, not real DOM behaviour.
function fakeElement(name, [left, top, right, bottom], { descendants = [], ...properties } = {}) {
  return {
    matches: (selector) => selector === name,
    querySelectorAll: (selector) => descendants.filter((element) => element.matches(selector)),
    getBoundingClientRect: () => ({ left, top, right, bottom, width: right - left, height: bottom - top }),
    ...properties,
  };
}
const fakeVideo = (rect, properties) =>
  fakeElement("video", rect, { paused: false, ended: false, videoWidth: 1920, videoHeight: 1080, ...properties });
const fakePlayer = (...descendants) => fakeElement("div", [0, 0, 1000, 1000], { descendants });

function selectElement(fullscreenElement) {
  const { candidates, videos } = snapshotVideos(fullscreenElement);
  const selected = selectPrimaryVideo(candidates);
  return selected && videos.get(selected.id);
}

test("a fullscreen video is the only candidate", () => {
  const video = fakeVideo([0, 0, 1000, 1000], { descendants: [fakeVideo([0, 0, 1000, 1000])] });
  assert.equal(snapshotVideos(video).candidates.length, 1);
  assert.equal(selectElement(video), video);
});

test("candidates are plain data measured inside the fullscreen element", () => {
  const video = fakeVideo([800, 800, 1200, 1100], { paused: true, ended: true });
  assert.deepEqual(snapshotVideos(fakePlayer(fakeElement("div", [0, 0, 9, 9]), video)).candidates, [
    { id: 0, paused: true, ended: true, visibleArea: 40000, videoWidth: 1920, videoHeight: 1080 },
  ]);
});

test("the selected candidate maps back to its own element", () => {
  const outside = fakeVideo([1000, 0, 3000, 1000]);
  const overflowing = fakeVideo([900, 0, 2900, 1000]);
  const visible = fakeVideo([0, 0, 500, 500]);
  assert.equal(selectElement(fakePlayer(outside, overflowing, visible)), visible);
});

test("nothing is selected without a usable video", () => {
  assert.equal(selectElement(fakePlayer()), null);
  assert.equal(selectElement(fakePlayer(fakeVideo([1100, 0, 1200, 100]))), null);
  assert.equal(selectElement(fakePlayer(fakeVideo([0, 0, 500, 500], { videoWidth: 0, videoHeight: 0 }))), null);
});

test("orientation follows the selected video's own dimensions, not its displayed shape", () => {
  const decide = (fullscreenElement) => {
    const { videoWidth, videoHeight } = selectPrimaryVideo(snapshotVideos(fullscreenElement).candidates);
    return decideOrientation(videoWidth, videoHeight, 1080, 2400);
  };
  const tallBox = [0, 0, 300, 900];
  const wideBox = [0, 0, 900, 300];
  assert.equal(decide(fakePlayer(fakeVideo(tallBox))), "landscape");
  assert.equal(decide(fakePlayer(fakeVideo(wideBox, { videoWidth: 1080, videoHeight: 1920 }))), "portrait");
});

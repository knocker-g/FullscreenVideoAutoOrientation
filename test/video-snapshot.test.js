import assert from "node:assert/strict";
import { test } from "node:test";
import { snapshotVideos } from "../src/chromium/video-snapshot.js";
import { decideOrientation } from "../src/core/orientation-policy.js";
import { selectPrimaryVideo } from "../src/core/video-selection.js";
import { createRoot, createVideoAt, DEVICE } from "./fakes.js";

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

test("frames and shadow trees are left alone, and videos next to them are still found", () => {
  const video = fakeVideo([0, 0, 500, 500]);
  const opened = [];
  const closedTo = (name, ...properties) =>
    Object.defineProperties(
      fakeElement(name, [0, 0, 1000, 1000]),
      Object.fromEntries(properties.map((property) => [property, { get: () => opened.push(property) }])),
    );
  const frame = closedTo("iframe", "contentDocument", "contentWindow");
  const host = closedTo("x-player", "shadowRoot");
  assert.equal(selectElement(fakePlayer(frame, video, host)), video);
  assert.equal(selectElement(fakePlayer(frame, host)), null);
  assert.equal(selectElement(frame), null);
  assert.deepEqual(opened, []);
});

// A fullscreen root without height: the viewport stands in for it, and only then.

function snapshotRoot(videos, { change, ...options } = {}) {
  const document = {};
  const root = createRoot(document, videos, options);
  document.fullscreenElement = root;
  const element = change?.(document, root) ?? root;
  return snapshotVideos(element);
}
const areas = ({ candidates }) => candidates.map(({ visibleArea }) => visibleArea);

for (const [name, rect, area] of [
  ["first", DEVICE.firstRect, 94941],
  ["next frame", DEVICE.nextRect, 95352],
]) {
  test(`device values, ${name}: the video in a root without height is selected`, () => {
    const video = createVideoAt(rect);
    const snapshot = snapshotRoot([video]);
    assert.deepEqual(areas(snapshot), [area]);
    const selected = selectPrimaryVideo(snapshot.candidates);
    assert.equal(snapshot.videos.get(selected.id), video);
    const { width, height } = DEVICE.screen;
    assert.equal(decideOrientation(selected.videoWidth, selected.videoHeight, width, height), "landscape");
    assert.deepEqual(snapshot.bounds, {
      source: "viewport",
      measured: { width: 411.4, height: 0 },
      rect: { left: 0, top: 0, right: 411, bottom: 923, width: 411, height: 923 },
    });
  });
}

for (const [name, options] of [
  ["a root with a small height", { rect: [0, 0, 411.4, 0.5] }],
  ["a root without width", { rect: [0, 0, 0, 0] }],
  ["a root with a negative width", { rect: [10, 0, 0, 0] }],
  ["a root with a value that is not finite", { rect: [NaN, 0, 411, 0] }],
  ["a root at an infinite position", { rect: [0, Infinity, 411, Infinity] }],
  ["another element with the html tag", {
    change: (document, root) => (document.fullscreenElement = { ...root }),
  }],
  ["a root that is not the fullscreen element", {
    change: (document, root) => {
      document.fullscreenElement = { ...root };
      return root;
    },
  }],
  ["a root outside fullscreen", { change: (document) => void (document.fullscreenElement = null) }],
  ...[0, -1, NaN, Infinity, undefined, "923"].flatMap((value) => [
    [`viewport height ${value}`, { viewport: { innerWidth: 411, innerHeight: value } }],
    [`viewport width ${value}`, { viewport: { innerWidth: value, innerHeight: 923 } }],
  ]),
]) {
  test(`the viewport is not used for ${name}`, () => {
    // The video starts at 60 px, so only the viewport could make it visible.
    const snapshot = snapshotRoot([createVideoAt(DEVICE.firstRect)], options);
    assert.equal(snapshot.bounds.source, "element");
    assert.equal(selectPrimaryVideo(snapshot.candidates), null);
  });
}

test("a root with a height keeps its own rectangle", () => {
  const snapshot = snapshotRoot([createVideoAt([0, 700, 411, 931])], { rect: [0, 0, 411, 757] });
  assert.deepEqual(areas(snapshot), [411 * 57]);
  assert.equal(snapshot.bounds.source, "element");
});

test("inside the viewport the other selection rules stay the same", () => {
  const paused = { paused: true };
  const select = (...videos) => {
    const snapshot = snapshotRoot(videos);
    return snapshot.videos.get(selectPrimaryVideo(snapshot.candidates)?.id);
  };
  for (const rect of [[0, 923, 411, 1154], [411, 0, 800, 231], [0, -231, 411, 0], [0, 2000, 411, 2231], [0, 0, 0, 0]]) {
    assert.equal(select(createVideoAt(rect)), undefined, String(rect));
  }
  assert.equal(select(createVideoAt(DEVICE.firstRect, { videoWidth: 0, videoHeight: 0 })), undefined);
  const small = createVideoAt([0, 0, 100, 100]);
  const large = createVideoAt([0, 100, 200, 300]);
  const mostlyOutside = createVideoAt([0, 900, 411, 5000]);
  const largePaused = createVideoAt([0, 0, 411, 923], paused);
  assert.equal(select(small, large, mostlyOutside, largePaused), large);
  assert.equal(select(small, createVideoAt([100, 0, 200, 100])), small, "the first of equal areas");
});

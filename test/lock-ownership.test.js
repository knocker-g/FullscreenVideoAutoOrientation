// The orientation is released only while one of our own requests is pending or granted, so
// that pages without a suitable video, and their own locks, are left alone.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createOrientationController } from "../src/chromium/orientation-controller.js";
import {
  captureConsole,
  createBrowser,
  createDeferred,
  createMeasuredVideo,
  createVideo,
  flush,
} from "./fakes.js";

const ON = { enabled: true, source: "stored" };
const square = () => createVideo({ width: 1000, height: 1000 });
const portrait = () => createVideo({ width: 1080, height: 1920 });
const noVideo = () => createVideo({ localName: "div", matches: () => false });
const refuse = () => Promise.reject(new DOMException("", "NotSupportedError"));
const throwError = () => {
  throw new TypeError("");
};

function setup(t, options) {
  captureConsole(t);
  const browser = createBrowser(options);
  const controller = createOrientationController(browser);
  controller.initialize(ON);
  return {
    ...browser,
    change(element) {
      browser.document.fullscreenElement = element;
      controller.handleFullscreenChange();
    },
    turnOff: () => controller.handleEnabledChange({ previous: true, enabled: false }),
    turnOn: () => controller.handleEnabledChange({ previous: false, enabled: true }),
  };
}

/** A lock whose requests are settled by the test, in any order. */
function createRequests() {
  const requests = [];
  return { requests, lock: () => requests[requests.push(createDeferred()) - 1].promise };
}

const LEAVING = {
  exit: ({ change }) => change(null),
  "turning off": ({ turnOff }) => turnOff(),
};

for (const [name, element, lock, locks] of [
  ["no video", noVideo, undefined, 0],
  ["a square video", square, undefined, 0],
  ["a video without metadata", () => createVideo({ width: 0, height: 0 }), undefined, 0],
  ["a failed measurement", () => createMeasuredVideo({ failAt: [1] }), undefined, 0],
  ["a lock that throws", createVideo, throwError, 1],
  ["a refused lock", createVideo, refuse, 1],
]) {
  for (const [how, leave] of Object.entries(LEAVING)) {
    test(`nothing is released after ${name}: ${how}`, async (t) => {
      const page = setup(t, { lock });
      page.change(element());
      await flush();
      leave(page);
      assert.deepEqual(page.calls, Array(locks).fill("lock landscape"));
    });
  }
}

test("an exit without an enter releases nothing", (t) => {
  const page = setup(t);
  page.change(null);
  assert.deepEqual(page.calls, []);
});

for (const [state, settle] of [
  ["pending", () => {}],
  ["granted", ([request]) => request.resolve()],
]) {
  for (const [how, leave] of Object.entries(LEAVING)) {
    test(`a ${state} request is released once: ${how}`, async (t) => {
      const { requests, lock } = createRequests();
      const page = setup(t, { lock });
      page.change(createVideo());
      settle(requests);
      await flush();
      leave(page);
      assert.deepEqual(page.calls, ["lock landscape", "unlock"]);
      page.change(null);
      page.turnOff();
      page.turnOn();
      page.change(null);
      assert.deepEqual(page.calls, ["lock landscape", "unlock"]);
    });
  }
}

for (const [result, settle] of [
  ["granted", (request) => request.resolve()],
  ["refused", (request) => request.reject(new Error(""))],
  ["cancelled", (request) => request.reject(new DOMException("", "AbortError"))],
]) {
  test(`a request ${result} after its release changes nothing`, async (t) => {
    const { requests, lock } = createRequests();
    const page = setup(t, { lock });
    page.change(createVideo());
    page.change(null);
    settle(requests[0]);
    await flush();
    page.change(noVideo());
    page.change(null);
    assert.deepEqual(page.calls, ["lock landscape", "unlock"]);
  });

  test(`an old request ${result} late does not drop the new one`, async (t) => {
    const { requests, lock } = createRequests();
    const page = setup(t, { lock });
    page.change(createVideo());
    page.change(portrait());
    settle(requests[0]);
    await flush();
    assert.deepEqual(page.calls, ["lock landscape", "lock portrait"]);
    requests[1].resolve();
    await flush();
    page.change(null);
    assert.deepEqual(page.calls, ["lock landscape", "lock portrait", "unlock"]);
  });
}

// Fullscreen moves to another element without an exit.

for (const [name, element] of [["no video", noVideo], ["a square video", square]]) {
  test(`a granted lock is released when replaced by ${name}, and only once`, async (t) => {
    const page = setup(t);
    page.change(createVideo());
    await flush();
    page.change(element());
    page.change(null);
    assert.deepEqual(page.calls, ["lock landscape", "unlock"]);
  });
}

const cancel = () => Promise.reject(new DOMException("", "AbortError"));

for (const [name, fail] of [["throws", throwError], ["is refused", refuse], ["is cancelled", cancel]]) {
  test(`a granted lock is released when the request that replaces it ${name}`, async (t) => {
    let count = 0;
    const page = setup(t, { lock: () => (++count === 1 ? Promise.resolve() : fail()) });
    page.change(createVideo());
    await flush();
    page.change(portrait());
    await flush();
    assert.deepEqual(page.calls, ["lock landscape", "lock portrait", "unlock"]);
    page.change(null);
    assert.equal(page.calls.length, 3);
  });
}

test("nothing is left to release when both the old and the new request fail", async (t) => {
  const { requests, lock } = createRequests();
  const page = setup(t, { lock });
  page.change(createVideo());
  page.change(portrait());
  requests[0].reject(new DOMException("", "AbortError"));
  requests[1].reject(new DOMException("", "NotSupportedError"));
  await flush();
  page.change(null);
  assert.deepEqual(page.calls, ["lock landscape", "lock portrait"]);
});

test("a refusal that arrives after exit does not release again", async (t) => {
  const { requests, lock } = createRequests();
  const page = setup(t, { lock });
  page.change(createVideo());
  requests[0].resolve();
  await flush();
  page.change(portrait());
  page.change(null);
  requests[1].reject(new Error(""));
  await flush();
  assert.deepEqual(page.calls, ["lock landscape", "lock portrait", "unlock"]);
});

test("a release that fails is tried again only by a later exit of its own", async (t) => {
  let count = 0;
  const page = setup(t, { unlock: () => ++count === 1 && throwError() });
  page.change(createVideo());
  await flush();
  page.change(null);
  await flush();
  assert.deepEqual(page.calls, ["lock landscape", "unlock"]);
  page.change(null);
  page.change(null);
  assert.deepEqual(page.calls, ["lock landscape", "unlock", "unlock"]);
});

test("a granted lock is released when the next request cannot be made", async (t) => {
  const page = setup(t);
  page.change(createVideo());
  await flush();
  page.screen.orientation.lock = undefined;
  page.change(portrait());
  assert.deepEqual(page.calls, ["lock landscape", "unlock"]);
  page.change(null);
  assert.equal(page.calls.length, 2);
});

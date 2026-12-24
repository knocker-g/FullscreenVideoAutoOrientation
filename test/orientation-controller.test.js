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
import { FIRST_READ_SCENARIOS } from "./first-read-scenarios.js";

const ON = { enabled: true, source: "stored" };
const OFF = { enabled: false, source: "stored" };
const TURNED_OFF = { previous: true, enabled: false };
const TURNED_ON = { previous: false, enabled: true };

function setup(t, { initial, ...options } = {}) {
  const console = captureConsole(t);
  const browser = createBrowser(options);
  const controller = createOrientationController(browser);
  const change = (element) => {
    browser.document.fullscreenElement = element;
    controller.handleFullscreenChange();
  };
  if (initial) controller.initialize(initial);
  return { ...browser, console, controller, change };
}

const portraitVideo = () => createVideo({ width: 1080, height: 1920 });

test("enter locks the best orientation once and exit unlocks", (t) => {
  const { calls, change } = setup(t, { initial: ON });
  change(createVideo());
  assert.deepEqual(calls, ["lock landscape"]);
  change(null);
  assert.deepEqual(calls, ["lock landscape", "unlock"]);
  change(portraitVideo());
  assert.deepEqual(calls, ["lock landscape", "unlock", "lock portrait"]);
});

test("requests the lock even if the screen already has that orientation", (t) => {
  const { calls, change, screen } = setup(t, { initial: ON });
  Object.assign(screen, { width: 2400, height: 1080 });
  screen.orientation.type = "landscape-primary";
  change(createVideo());
  assert.deepEqual(calls, ["lock landscape"]);
});

for (const [name, element] of [
  ["a square video", createVideo({ width: 1000, height: 1000 })],
  ["a video without metadata", createVideo({ width: 0, height: 0 })],
  ["no video", createVideo({ localName: "div", matches: () => false })],
]) {
  test(`does not lock for ${name}`, (t) => {
    const { calls, change } = setup(t, { initial: ON });
    change(element);
    assert.deepEqual(calls, []);
  });
}

test("does not lock when the screen size is invalid", (t) => {
  const { calls, change, screen } = setup(t, { initial: ON });
  screen.width = 0;
  change(createVideo());
  assert.deepEqual(calls, []);
});

// ENTER while the first read is pending.

test("enter during the first read waits and is controlled once if on", (t) => {
  const { calls, change, controller } = setup(t);
  change(createVideo());
  assert.deepEqual(calls, []);
  controller.initialize(ON);
  controller.initialize(ON);
  assert.deepEqual(calls, ["lock landscape"]);
});

test("enter during the first read is never controlled if off", (t) => {
  const { calls, change, controller } = setup(t);
  change(createVideo());
  controller.initialize(OFF);
  controller.handleEnabledChange(TURNED_ON);
  assert.deepEqual(calls, []);
});

test("exit during the first read discards the waiting enter", (t) => {
  const { calls, change, controller } = setup(t);
  change(createVideo());
  change(null);
  controller.initialize(ON);
  assert.deepEqual(calls, []);
});

test("only the latest enter is controlled after the first read", (t) => {
  const { calls, change, controller } = setup(t);
  change(createVideo());
  change(portraitVideo());
  controller.initialize(ON);
  assert.deepEqual(calls, ["lock portrait"]);
});

test("re-entering with the same element during the first read is controlled once", (t) => {
  const { calls, change, controller } = setup(t);
  const video = createVideo();
  change(video);
  change(null);
  change(video);
  controller.initialize(ON);
  assert.deepEqual(calls, ["lock landscape"]);
});

test("a waiting enter is stale if fullscreen has already moved on", (t) => {
  const { calls, change, controller, document } = setup(t);
  change(createVideo());
  document.fullscreenElement = null; // the event has not been delivered yet
  controller.initialize(ON);
  assert.deepEqual(calls, []);
});

test("an exited enter is not revived by a re-entry whose event is still to come", (t) => {
  const { calls, change, controller, document } = setup(t);
  const video = createVideo();
  change(video);
  change(null);
  document.fullscreenElement = video;
  controller.initialize(ON);
  assert.deepEqual(calls, []);
  controller.handleFullscreenChange();
  assert.deepEqual(calls, ["lock landscape"]);
});

// A change notification that overtakes the first read.

test("an old read cannot turn a newer OFF back on", (t) => {
  const { calls, change, controller } = setup(t);
  controller.handleEnabledChange(TURNED_OFF);
  controller.initialize(ON);
  change(createVideo());
  assert.deepEqual(calls, []);
});

test("an old read cannot turn a newer ON off", (t) => {
  const { calls, change, controller } = setup(t);
  controller.handleEnabledChange(TURNED_ON);
  controller.initialize(OFF);
  change(createVideo());
  assert.deepEqual(calls, ["lock landscape"]);
});

test("turning on during the first read does not revive an enter made while off", (t) => {
  const { calls, change, controller } = setup(t);
  change(createVideo());
  controller.handleEnabledChange(TURNED_ON);
  controller.initialize(ON);
  assert.deepEqual(calls, []);
});

test("storing the default during the first read keeps the waiting enter", (t) => {
  const { calls, change, controller } = setup(t);
  change(createVideo());
  controller.handleEnabledChange({ previous: true, enabled: true });
  controller.initialize(ON);
  assert.deepEqual(calls, ["lock landscape"]);
});

test("turning off during the first read drops the waiting enter", (t) => {
  const { calls, change, controller } = setup(t);
  change(createVideo());
  controller.handleEnabledChange(TURNED_OFF);
  controller.initialize(ON);
  controller.handleEnabledChange(TURNED_ON);
  assert.deepEqual(calls, []);
});

for (const { name, run, stored, expected } of FIRST_READ_SCENARIOS) {
  for (const [result, read] of [
    ["an old value", { enabled: stored.enabled !== false, source: "stored" }],
    ["a failure", { enabled: true, source: "failed" }],
  ]) {
    test(`first read pending: ${name}; the read ends with ${result}`, (t) => {
      const { calls, change, controller } = setup(t);
      const video = createVideo();
      run({
        enter: () => change(video),
        exit: () => change(null),
        notify: (oldValue, newValue) =>
          controller.handleEnabledChange({ previous: oldValue !== false, enabled: newValue }),
      });
      assert.deepEqual(calls, [], "before the read ends");
      controller.initialize(read);
      assert.deepEqual(calls, expected, "after the read ends");
    });
  }
}

// Toggling.

test("a change that leaves the setting on does not evaluate the session again", (t) => {
  const { calls, change, controller } = setup(t, { initial: ON });
  change(createVideo());
  controller.handleEnabledChange({ previous: true, enabled: true });
  assert.deepEqual(calls, ["lock landscape"]);
});

test("turning off in fullscreen unlocks at once and exit then does nothing", (t) => {
  const { calls, change, controller } = setup(t, { initial: ON });
  change(createVideo());
  controller.handleEnabledChange(TURNED_OFF);
  assert.deepEqual(calls, ["lock landscape", "unlock"]);
  controller.handleEnabledChange(TURNED_OFF);
  change(null);
  change(createVideo());
  change(null);
  assert.deepEqual(calls, ["lock landscape", "unlock"]);
});

test("turning on again does not re-evaluate the session, but the next enter works", (t) => {
  const { calls, change, controller } = setup(t, { initial: ON });
  change(createVideo());
  controller.handleEnabledChange(TURNED_OFF);
  controller.handleEnabledChange(TURNED_ON);
  assert.deepEqual(calls, ["lock landscape", "unlock"]);
  change(null);
  change(portraitVideo());
  assert.deepEqual(calls, ["lock landscape", "unlock", "lock portrait"], "nothing is left to release on exit");
});

test("turning off outside fullscreen does not touch the orientation", (t) => {
  const { calls, controller } = setup(t, { initial: ON });
  controller.handleEnabledChange(TURNED_OFF);
  assert.deepEqual(calls, []);
});

test("turning off after leaving fullscreen but before the event still unlocks", (t) => {
  const { calls, change, controller, document } = setup(t, { initial: ON });
  change(createVideo());
  document.fullscreenElement = null;
  controller.handleEnabledChange(TURNED_OFF);
  controller.handleFullscreenChange();
  assert.deepEqual(calls, ["lock landscape", "unlock"]);
});

// Pending and late lock results.

for (const [name, release] of [
  ["exit", ({ change }) => change(null)],
  ["turning off", ({ controller }) => controller.handleEnabledChange(TURNED_OFF)],
]) {
  test(`${name} releases a pending lock without waiting, and its AbortError is not a failure`, async (t) => {
    const pending = createDeferred();
    const context = setup(t, { initial: ON, lock: () => pending.promise });
    context.change(createVideo());
    release(context);
    assert.deepEqual(context.calls, ["lock landscape", "unlock"]);
    pending.reject(new DOMException("cancelled", "AbortError"));
    await flush();
    assert.deepEqual(context.calls, ["lock landscape", "unlock"]);
    assert.deepEqual(context.console.entries, []);
  });
}

for (const [name, settle] of [
  ["resolution", (pending) => pending.resolve()],
  ["rejection", (pending) => pending.reject(new Error("late"))],
]) {
  test(`a late ${name} does not affect the next session with the same element`, async (t) => {
    const requests = [];
    const { calls, change } = setup(t, {
      initial: ON,
      lock: () => requests[requests.push(createDeferred()) - 1].promise,
    });
    const video = createVideo();
    change(video);
    change(null);
    change(video);
    settle(requests[0]);
    await flush();
    assert.deepEqual(calls, ["lock landscape", "unlock", "lock landscape"]);
    requests[1].resolve();
    await flush();
    change(null);
    assert.equal(calls.at(-1), "unlock");
    assert.equal(calls.length, 4);
  });
}

// Fullscreen moving to another element without an exit event.

test("a replacing session releases the old lock only if it has no target itself", (t) => {
  const { calls, change } = setup(t, { initial: ON });
  change(createVideo());
  change(portraitVideo());
  assert.deepEqual(calls, ["lock landscape", "lock portrait"]);
  change(createVideo({ width: 1000, height: 1000 }));
  assert.deepEqual(calls, ["lock landscape", "lock portrait", "unlock"]);
});

// API failures: one attempt, a diagnostic, and no exception.

test("a rejected lock is reported once and not retried", async (t) => {
  const error = new DOMException("denied for https://example.test/private", "SecurityError");
  const { calls, change, console } = setup(t, { initial: ON, lock: () => Promise.reject(error) });
  change(createVideo());
  await flush();
  assert.deepEqual(calls, ["lock landscape"]);
  assert.deepEqual(console.entries, ['warn [FVAO] lock rejected {"session":1,"cause":"SecurityError"}']);
});

test("a throwing unlock is reported", (t) => {
  const fail = () => {
    throw new TypeError("unsupported");
  };
  const { calls, change, console } = setup(t, { initial: ON, unlock: fail });
  change(createVideo());
  change(null);
  assert.deepEqual(calls, ["lock landscape", "unlock"]);
  assert.deepEqual(console.entries, ['warn [FVAO] unlock failed {"cause":"TypeError"}']);
});

for (const [name, orientation] of [["an empty", {}], ["no", undefined]]) {
  test(`${name} orientation API is reported and ignored`, (t) => {
    const { screen, change, console } = setup(t, { initial: ON });
    screen.orientation = orientation;
    change(createVideo());
    change(null);
    assert.deepEqual(console.entries, ['warn [FVAO] lock unavailable {"session":1}']);
  });
}

test("a missing unlock is reported when there is a lock to release", (t) => {
  const { screen, change, console } = setup(t, { initial: ON });
  change(createVideo());
  screen.orientation = undefined;
  change(null);
  assert.deepEqual(console.entries, ["warn [FVAO] unlock unavailable"]);
});

test("an error while reading the page is reported and does not escape", (t) => {
  const { calls, change, console } = setup(t, { initial: ON });
  const matches = () => {
    throw new Error("broken");
  };
  change(createVideo({ matches }));
  assert.deepEqual(calls, []);
  assert.ok(console.has("evaluation failed"));
});

// Measuring: only what the decision needs, and a failure stays inside its own session.

const createContainer = (videos, options) =>
  createMeasuredVideo({ ...options, localName: "div", matches: () => false, querySelectorAll: () => videos });

test("each element is measured only for the decision, not again for the log", (t) => {
  const { calls, change } = setup(t, { initial: ON });
  const video = createMeasuredVideo();
  const element = createContainer([video]);
  change(element);
  assert.deepEqual([element.measurements, video.measurements], [1, 1]);
  const fullscreenVideo = createMeasuredVideo();
  change(fullscreenVideo);
  assert.equal(fullscreenVideo.measurements, 2, "once as the bounds and once as the video");
  assert.deepEqual(calls, ["lock landscape", "lock landscape"]);
});

test("nothing is measured while off or while the setting is being read", (t) => {
  const { change, controller } = setup(t);
  const waiting = createMeasuredVideo();
  change(waiting);
  assert.equal(waiting.measurements, 0);
  controller.initialize(OFF);
  const ignored = createMeasuredVideo();
  change(ignored);
  assert.deepEqual([waiting.measurements, ignored.measurements], [0, 0]);
});

for (const [name, create] of [
  ["a fullscreen video", createMeasuredVideo],
  ["a video in a container", (options) => createContainer([createMeasuredVideo(options)])],
  ["a container", (options) => createContainer([createVideo()], options)],
]) {
  test(`a failed measurement of ${name} means no lock, and the next enter works`, (t) => {
    const { calls, change, console } = setup(t, { initial: ON });
    change(create({ failAt: [1] }));
    assert.deepEqual(calls, []);
    assert.deepEqual(console.entries, [
      'warn [FVAO] evaluation failed {"session":1,"stage":"measurement","cause":"Error"}',
    ]);
    change(null);
    change(create());
    assert.deepEqual(calls, ["lock landscape"]);
  });
}

test("a measurement that only a log would need cannot prevent the lock", (t) => {
  const { calls, change } = setup(t, { initial: ON });
  change(createMeasuredVideo({ failAt: [3, 4, 5, 6] }));
  assert.deepEqual(calls, ["lock landscape"]);
});

test("a failed measurement still releases the lock of the session it replaces", (t) => {
  const { calls, change } = setup(t, { initial: ON });
  change(createVideo());
  change(createMeasuredVideo({ failAt: [1] }));
  assert.deepEqual(calls, ["lock landscape", "unlock"]);
  change(null);
  change(createVideo());
  assert.deepEqual(calls, ["lock landscape", "unlock", "lock landscape"]);
});

test("a failed measurement after the first read does not escape either", (t) => {
  const { calls, change, controller, console } = setup(t);
  change(createMeasuredVideo({ failAt: [1] }));
  controller.initialize(ON);
  assert.deepEqual(calls, []);
  assert.ok(console.has("evaluation failed"));
});

/** Replaces a screen dimension by one that counts its reads; `read(n)` gives the nth value. */
function countReads(screen, name, read) {
  const counter = { reads: 0 };
  Object.defineProperty(screen, name, { get: () => read(++counter.reads) });
  return counter;
}

for (const name of ["width", "height"]) {
  test(`screen ${name} is read once, so a failing second read cannot prevent the lock`, (t) => {
    const { calls, change, screen, console } = setup(t, { initial: ON });
    const value = { width: 412, height: 924 };
    const counters = ["width", "height"].map((key) =>
      countReads(screen, key, (count) => {
        if (key === name && count > 1) throw new Error("broken");
        return value[key];
      }),
    );
    change(createVideo());
    assert.deepEqual(calls, ["lock landscape"]);
    assert.deepEqual(counters.map(({ reads }) => reads), [1, 1]);
    assert.deepEqual(console.warnings(), []);
  });

  test(`a failing first read of screen ${name} stops safely, and the next enter works`, (t) => {
    const { calls, change, screen, console } = setup(t, { initial: ON });
    countReads(screen, name, (count) => {
      if (count === 1) throw new Error("broken");
      return 1000;
    });
    change(createVideo());
    assert.deepEqual(calls, []);
    assert.ok(console.has('evaluation failed {"session":1,"stage":"decision"'));
    change(null);
    change(createVideo());
    assert.deepEqual(calls, ["lock landscape"]);
  });
}

test("a failure after measuring names its stage", (t) => {
  const { calls, change, screen, console } = setup(t, { initial: ON });
  Object.defineProperty(screen, "width", { get() { throw new Error("broken"); } });
  change(createVideo());
  assert.deepEqual(calls, []);
  assert.ok(console.has('"stage":"decision"'));
});

test("a normal session writes nothing to the console", async (t) => {
  const { change, console, controller } = setup(t);
  change(createVideo());
  controller.initialize(ON);
  await flush();
  change(null);
  for (const element of [createContainer([createVideo()]), createContainer([]), createVideo({ width: 9, height: 9 })]) {
    change(element);
    await flush();
  }
  controller.handleEnabledChange(TURNED_OFF);
  controller.handleEnabledChange(TURNED_ON);
  assert.deepEqual(console.entries, []);
});

for (const [name, error, cause] of [
  ["a known error", new DOMException("secret https://example.test/secret", "NotSupportedError"), "NotSupportedError"],
  ["an error with a foreign name", Object.assign(new Error("secret"), { name: "secret" }), "other"],
  ["a text", "secret", "other"],
  ["nothing", undefined, "other"],
]) {
  test(`failures are classified without their text: ${name}`, async (t) => {
    const throwIt = () => {
      throw error;
    };
    const secret = { currentSrc: "blob:secret", src: "secret", title: "secret", id: "secret", localName: "secret" };
    const page = setup(t, { initial: ON, lock: () => Promise.reject(error) });
    const { change, console } = page;
    change(createVideo(secret));
    await flush();
    change(createVideo({ ...secret, matches: throwIt }));
    page.screen.orientation.lock = throwIt;
    change(createVideo(secret));
    page.screen.orientation.lock = () => Promise.resolve();
    page.screen.orientation.unlock = throwIt;
    change(createVideo(secret));
    change(null);
    assert.deepEqual(console.entries, [
      `warn [FVAO] lock rejected {"session":1,"cause":"${cause}"}`,
      `warn [FVAO] evaluation failed {"session":2,"stage":"measurement","cause":"${cause}"}`,
      `warn [FVAO] lock threw {"session":3,"cause":"${cause}"}`,
      `warn [FVAO] unlock failed {"cause":"${cause}"}`,
    ]);
  });
}

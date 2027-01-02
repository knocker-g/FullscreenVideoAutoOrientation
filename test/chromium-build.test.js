import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import {
  createBrowser,
  createChrome,
  createDeferred,
  createMeasuredVideo,
  createRoot,
  createVideo,
  createVideoAt,
  DEVICE,
  flush,
} from "./fakes.js";
import { FIRST_READ_SCENARIOS } from "./first-read-scenarios.js";
import { readIcon } from "./read-icon.js";

const dist = new URL("../dist/chromium/", import.meta.url);
const read = (name) => readFile(new URL(name, dist), "utf8");
const manifest = JSON.parse(await read("manifest.json"));
const contentScript = manifest.content_scripts[0];
const SIZES = [16, 32, 48, 128];
const scripts = [manifest.background.service_worker, ...contentScript.js];

test("manifest declares only the approved keys", async () => {
  assert.deepEqual(Object.keys(manifest).sort(), [
    "action",
    "background",
    "content_scripts",
    "default_locale",
    "description",
    "icons",
    "manifest_version",
    "name",
    "permissions",
    "version",
  ]);
  assert.equal(manifest.manifest_version, 3);
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(manifest.version, pkg.version);
});

test("manifest requests only the storage permission", () => {
  assert.deepEqual(manifest.permissions, ["storage"]);
});

test("content script is static, HTTPS-only, top-frame, isolated and idle", () => {
  assert.equal(manifest.content_scripts.length, 1);
  const { world = "ISOLATED", all_frames = false, run_at = "document_idle", ...rest } = contentScript;
  assert.equal(world, "ISOLATED");
  assert.equal(all_frames, false);
  assert.equal(run_at, "document_idle");
  // Exact match also rejects additions such as match_about_blank.
  assert.deepEqual(rest, { matches: ["https://*/*"], js: ["content.js"] });
});

test("action has no popup and the worker is a classic script", () => {
  assert.deepEqual(Object.keys(manifest.action), ["default_title", "default_icon"]);
  assert.deepEqual(manifest.background, { service_worker: "service-worker.js" });
});

test("output holds exactly the manifest and the scripts it references", async () => {
  assert.deepEqual((await readdir(dist)).sort(), ["_locales", "icons", "manifest.json", ...scripts].sort());
});

test("icons for both states exist, and the manifest uses the ON set", async () => {
  const expected = Object.fromEntries(SIZES.map((size) => [size, `icons/icon${size}.png`]));
  assert.deepEqual(manifest.icons, expected);
  assert.deepEqual(manifest.action.default_icon, expected);
  const names = SIZES.flatMap((size) => [`icon${size}.png`, `icon${size}_off.png`]);
  assert.deepEqual((await readdir(new URL("icons/", dist))).sort(), names.sort());
});

for (const size of SIZES) {
  test(`${size}px icons are transparent RGBA with a white play mark and distinct states`, async () => {
    const on = await readIcon(new URL(`icons/icon${size}.png`, dist), size);
    const off = await readIcon(new URL(`icons/icon${size}_off.png`, dist), size);
    for (const pixel of [on, off]) {
      for (const [x, y] of [[0, 0], [size - 1, 0], [0, size - 1], [size - 1, size - 1]]) {
        assert.equal(pixel(x, y)[3], 0, "corners are transparent");
      }
    }
    const center = size / 2 - 1;
    assert.deepEqual(on(center, center), [0xff, 0xff, 0xff, 255]);
    assert.deepEqual(off(center, center), [0xbe, 0xc5, 0xd0, 255], "muted when off");
    // Middle of the upper arrow: red when on, grey when off. At 16 px its edge is blended.
    const [x, y] = [size / 2, Math.floor((18 / 128) * size)];
    for (const [pixel, color] of [[on(x, y), [0xff, 0x41, 0x38, 255]], [off(x, y), [0xa3, 0x92, 0x99, 255]]]) {
      pixel.forEach((value, index) => assert.ok(Math.abs(value - color[index]) <= (size === 16 ? 8 : 0), `${pixel}`));
    }
  });
}

for (const name of scripts) {
  test(`${name} is a self-contained classic IIFE`, async () => {
    const code = await read(name);
    assert.match(code, /^"use strict";\s*\(\(\) => \{[\s\S]+\}\)\(\);\s*$/);
    // vm.Script parses classic scripts, so remaining import/export syntax is a SyntaxError.
    assert.doesNotThrow(() => new vm.Script(code, { filename: name }));
    assert.doesNotMatch(
      code,
      /\bimport\s*\(|\bimportScripts\b|\beval\b|\bnew Function\b|\bfetch\b|\bXMLHttpRequest\b|\bWebSocket\b|\bsendBeacon\b|\bcookie\b|https?:/,
    );
  });
}

test("worker contains no DOM, fullscreen or orientation handling", async () => {
  assert.doesNotMatch(
    await read(manifest.background.service_worker),
    /\bdocument\b|\bwindow\b|\bscreen\b|fullscreen|orientation/i,
  );
});

// Synthetic tests of the built bundles: stubs, not a browser.
async function start(name, globals) {
  const messages = [];
  const log = (message) => messages.push(message);
  const console = { debug: log, log, info: log, warn: log, error: log };
  vm.runInNewContext(await read(name), { console, ...globals });
  return messages;
}

test("content bundle is wired from the events to the orientation API", async () => {
  const read = createDeferred();
  const chrome = createChrome({ get: () => read.promise });
  const browser = createBrowser();
  const messages = await start("content.js", { chrome, document: browser.document, screen: browser.screen });

  browser.change(createVideo());
  await flush();
  assert.deepEqual(browser.calls, [], "nothing happens before the setting is read");
  read.resolve({ enabled: true });
  await flush();
  assert.deepEqual(browser.calls, ["lock landscape"]);

  browser.dispatch({ isTrusted: false });
  assert.deepEqual(browser.calls, ["lock landscape"], "synthetic events are ignored");
  chrome.storage.onChanged.emit({ enabled: { oldValue: true, newValue: false } }, "sync");
  chrome.storage.onChanged.emit({ other: { newValue: false } }, "local");
  assert.deepEqual(browser.calls, ["lock landscape"], "unrelated changes are ignored");
  chrome.storage.onChanged.emit({ enabled: { oldValue: true, newValue: false } }, "local");
  assert.deepEqual(browser.calls, ["lock landscape", "unlock"]);
  chrome.storage.onChanged.emit({ enabled: { oldValue: false } }, "local");
  browser.change(null);
  assert.deepEqual(browser.calls, ["lock landscape", "unlock"], "there is nothing left to release");
  browser.change(createVideo());
  assert.equal(browser.calls.at(-1), "lock landscape", "a removed key means on");
  assert.deepEqual(messages, [], "normal use is not logged");
});

for (const { name, run, stored, expected } of FIRST_READ_SCENARIOS) {
  for (const [result, end] of [
    ["an old value", (read) => read.resolve(stored)],
    ["a failure", (read) => read.reject(new Error("storage broken"))],
  ]) {
    test(`content bundle, first read pending: ${name}; the read ends with ${result}`, async () => {
      const read = createDeferred();
      const chrome = createChrome({ get: () => read.promise });
      const { calls, change, document, screen } = createBrowser();
      await start("content.js", { chrome, document, screen });
      const video = createVideo();
      run({
        enter: () => change(video),
        exit: () => change(null),
        notify: (oldValue, newValue) =>
          chrome.storage.onChanged.emit({ enabled: { oldValue, newValue } }, "local"),
      });
      await flush();
      assert.deepEqual(calls, [], "before the read ends");
      end(read);
      await flush();
      assert.deepEqual(calls, expected, "after the read ends");
    });
  }
}

for (const [name, { stored = { enabled: true }, rect = DEVICE.firstRect, video, ...root }, expected] of [
  ["locks once and unlocks on exit", {}, ["lock landscape", "unlock"]],
  ["does nothing when off", { stored: { enabled: false } }, []],
  ["finds no video outside the viewport", { rect: [0, 923, 411, 1154] }, []],
  ["finds no video without metadata", { video: { videoWidth: 0, videoHeight: 0 } }, []],
  ["finds no video with an invalid viewport", { viewport: { innerWidth: 411, innerHeight: 0 } }, []],
]) {
  test(`content bundle, device values with a fullscreen root without height: ${name}`, async () => {
    const chrome = createChrome({ stored });
    const { calls, change, document, screen } = createBrowser();
    Object.assign(screen, DEVICE.screen);
    const element = createRoot(document, [createVideoAt(rect, video)], root);
    const messages = await start("content.js", { chrome, document, screen });
    await flush();
    change(element);
    await flush();
    change(null);
    assert.deepEqual(calls, expected);
    assert.deepEqual(messages, []);
  });
}

test("content bundle contains a failed measurement and works on the next enter", async () => {
  const chrome = createChrome();
  const { calls, change, document, screen } = createBrowser();
  const messages = await start("content.js", { chrome, document, screen });
  await flush();
  change(createMeasuredVideo({ failAt: [1] })); // would throw here if it escaped the listener
  change(null);
  assert.deepEqual(calls, []);
  assert.deepEqual(messages, ['[FVAO] evaluation failed {"session":1,"stage":"measurement","cause":"Error"}']);
  const video = createMeasuredVideo({ failAt: [3, 4, 5] });
  change(video);
  assert.deepEqual(calls, ["lock landscape"]);
  assert.equal(video.measurements, 2);
});

test("content bundle stays inactive when the stored setting is off", async () => {
  const chrome = createChrome({ stored: { enabled: false } });
  const browser = createBrowser();
  await start("content.js", { chrome, document: browser.document, screen: browser.screen });
  browser.change(createVideo());
  await flush();
  browser.change(null);
  assert.deepEqual(browser.calls, []);
});

test("worker bundle registers every listener synchronously and handles its events", async () => {
  const read = createDeferred();
  let reads = 0;
  const chrome = createChrome({ get: () => (reads++ === 0 ? read.promise : { ...chrome.stored }) });
  chrome.stored = { enabled: false };
  await start("service-worker.js", { chrome });
  const { action, runtime, storage } = chrome;
  for (const event of [action.onClicked, runtime.onInstalled, runtime.onStartup, storage.onChanged]) {
    assert.equal(event.listeners.length, 1);
  }
  action.onClicked.emit();
  read.resolve({ enabled: false });
  await flush();
  assert.deepEqual(chrome.stored, { enabled: true });
  assert.equal(chrome.toolbar.text, "");
});

for (const [name, stage] of [
  ["content.js", "content startup"],
  ["service-worker.js", "worker startup"],
]) {
  test(`${name} surfaces a startup failure with only its stage and kind`, async () => {
    const code = await read(name);
    assert.throws(
      () => vm.runInNewContext(code, { chrome: {}, console: {}, document: {}, screen: {} }),
      (error) => error.message === `[FVAO] ${stage} failed: TypeError` && !("cause" in error),
    );
  });
}

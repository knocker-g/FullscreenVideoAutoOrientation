import assert from "node:assert/strict";
import { test } from "node:test";
import { createActionController } from "../src/chromium/action-controller.js";
import { onEnabledChanged } from "../src/chromium/enabled-setting.js";
import { captureConsole, createChrome, createDeferred, flush } from "./fakes.js";

const failing = () => {
  throw new Error("storage broken");
};

function setup(t, options) {
  const console = captureConsole(t);
  const chrome = createChrome(options);
  globalThis.chrome = chrome;
  t.after(() => delete globalThis.chrome);
  const action = createActionController();
  onEnabledChanged(action.handleEnabledChange);
  return { action, chrome, console };
}

const SHOWN_ON = { icon: "icons/icon16.png", text: "" };
const SHOWN_OFF = { icon: "icons/icon16_off.png", text: "OFF" };
const shown = ({ toolbar: { icon, text } }) => ({ icon, text });

test("first install stores ON when the key is missing", async (t) => {
  const { action, chrome } = setup(t);
  await action.install();
  await action.sync();
  assert.deepEqual(chrome.stored, { enabled: true });
  assert.deepEqual(shown(chrome), SHOWN_ON);
});

test("install keeps a stored OFF and does not write after a failed read", async (t) => {
  const { action, chrome } = setup(t, { stored: { enabled: false } });
  await action.install();
  assert.deepEqual(chrome.stored, { enabled: false });
  chrome.storage.local.get = failing;
  chrome.stored = {};
  await action.install();
  assert.deepEqual(chrome.stored, {});
});

test("a restarted worker restores OFF with its badge", async (t) => {
  const { action, chrome } = setup(t, { stored: { enabled: false } });
  await action.sync();
  assert.deepEqual(chrome.toolbar, { ...SHOWN_OFF, background: "#D92D20", color: "#FFFFFF" });
});

for (const [name, options] of [
  ["a missing key", {}],
  ["an invalid value", { stored: { enabled: "false" } }],
  ["a failed read", { get: failing }],
]) {
  test(`${name} shows ON without writing`, async (t) => {
    const { action, chrome } = setup(t, { ...options, set: () => assert.fail("must not write") });
    await action.sync();
    assert.deepEqual(shown(chrome), SHOWN_ON);
  });
}

test("a click while the first read is pending toggles the stored value", async (t) => {
  const read = createDeferred();
  const { action, chrome } = setup(t, { stored: { enabled: false } });
  const { get } = chrome.storage.local;
  chrome.storage.local.get = () => read.promise;
  action.sync();
  const toggled = action.toggle();
  await flush();
  assert.equal(chrome.toolbar.icon, null);
  assert.deepEqual(chrome.stored, { enabled: false });
  chrome.storage.local.get = get;
  read.resolve({ enabled: false });
  await toggled;
  assert.deepEqual(chrome.stored, { enabled: true });
  assert.deepEqual(shown(chrome), SHOWN_ON);
});

test("quick clicks all count", async (t) => {
  const { action, chrome } = setup(t, { stored: { enabled: true } });
  await Promise.all([action.toggle(), action.toggle(), action.toggle()]);
  await flush();
  assert.deepEqual(chrome.stored, { enabled: false });
  assert.deepEqual(shown(chrome), SHOWN_OFF);
  await action.toggle();
  await flush();
  assert.deepEqual(chrome.stored, { enabled: true });
  assert.deepEqual(shown(chrome), SHOWN_ON);
});

test("a change that overtakes an old read wins", async (t) => {
  const read = createDeferred();
  const { action, chrome } = setup(t);
  const { get } = chrome.storage.local;
  chrome.storage.local.get = () => read.promise;
  action.sync();
  await flush();
  chrome.storage.local.get = get;
  await chrome.storage.local.set({ enabled: false });
  await flush();
  read.resolve({ enabled: true });
  await flush();
  assert.deepEqual(shown(chrome), SHOWN_OFF);
});

test("a failed write keeps the stored state on show, and the next click works", async (t) => {
  let set = failing;
  const { action, chrome, console } = setup(t, { stored: { enabled: true }, set: () => set() });
  await action.toggle();
  assert.deepEqual(chrome.stored, { enabled: true });
  assert.deepEqual(shown(chrome), SHOWN_ON);
  assert.ok(console.has('setting write failed {"requested":false'));
  set = () => {};
  await action.toggle();
  assert.deepEqual(shown(chrome), SHOWN_OFF);
});

test("a failed read shows ON even after OFF was known, and does not write", async (t) => {
  const { action, chrome } = setup(t, { stored: { enabled: false } });
  await action.sync();
  assert.deepEqual(shown(chrome), SHOWN_OFF);
  const { get } = chrome.storage.local;
  chrome.storage.local.get = failing;
  await action.sync();
  assert.deepEqual(shown(chrome), SHOWN_ON);
  assert.deepEqual(chrome.stored, { enabled: false });
  chrome.storage.local.get = get;
  await action.sync();
  assert.deepEqual(shown(chrome), SHOWN_OFF, "the stored OFF is restored once it can be read");
});

for (const enabled of [true, false]) {
  test(`a click while reads fail turns ON into OFF (stored: ${enabled})`, async (t) => {
    const { action, chrome } = setup(t, { stored: { enabled } });
    await action.sync();
    chrome.storage.local.get = failing;
    await action.toggle();
    await flush();
    assert.deepEqual(chrome.stored, { enabled: false });
    assert.deepEqual(shown(chrome), SHOWN_OFF, "a successful write is shown");
  });
}

test("a click while reads and writes both fail shows ON and changes nothing", async (t) => {
  const { action, chrome, console } = setup(t, { stored: { enabled: false }, set: failing });
  await action.sync();
  chrome.storage.local.get = failing;
  await action.toggle();
  assert.deepEqual(chrome.stored, { enabled: false });
  assert.deepEqual(shown(chrome), SHOWN_ON);
  assert.ok(console.has('setting write failed {"requested":false'));
});

test("a failed toolbar update is identified and repaired by the next sync", async (t) => {
  const fail = new Set(["setIcon"]);
  const { action, chrome, console } = setup(t, { stored: { enabled: false }, fail });
  await action.sync();
  assert.ok(console.has('toolbar update failed {"step":"icon","enabled":false'));
  assert.equal(chrome.toolbar.text, "OFF", "the other steps still run");
  fail.clear();
  await action.sync();
  assert.deepEqual(shown(chrome), SHOWN_OFF);
});

test("an unchanged state is not drawn again", async (t) => {
  const { action, chrome } = setup(t, { stored: { enabled: false } });
  await action.sync();
  const count = chrome.actionCalls.length;
  await action.sync();
  assert.equal(chrome.actionCalls.length, count);
});

test("normal use writes nothing to the console", async (t) => {
  const { action, console } = setup(t);
  await action.install();
  await action.sync();
  await action.toggle();
  await action.toggle();
  await flush();
  assert.deepEqual(console.entries, []);
});

test("failures are classified without their text", async (t) => {
  const { action, chrome, console } = setup(t, { get: failing, set: failing, fail: new Set(["setBadgeText"]) });
  await action.toggle();
  assert.deepEqual(chrome.stored, {});
  assert.deepEqual(console.entries, [
    'warn [FVAO] setting read failed {"cause":"Error"}',
    'warn [FVAO] setting write failed {"requested":false,"cause":"Error"}',
    'warn [FVAO] toolbar update failed {"step":"badge text","enabled":true,"cause":"Error"}',
  ]);
});

test("the badge works without the text colour API", async (t) => {
  const { action, chrome, console } = setup(t, { stored: { enabled: false }, textColor: false });
  await action.sync();
  assert.deepEqual(shown(chrome), SHOWN_OFF);
  assert.deepEqual(console.warnings(), []);
});

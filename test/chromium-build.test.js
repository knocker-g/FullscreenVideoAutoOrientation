import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const dist = new URL("../dist/chromium/", import.meta.url);
const read = (name) => readFile(new URL(name, dist), "utf8");
const manifest = JSON.parse(await read("manifest.json"));
const contentScript = manifest.content_scripts[0];
const scripts = [manifest.background.service_worker, ...contentScript.js];

test("manifest declares only the approved keys", async () => {
  assert.deepEqual(Object.keys(manifest).sort(), [
    "action",
    "background",
    "content_scripts",
    "description",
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

test("content script is static, YouTube-only, top-frame, isolated and idle", () => {
  assert.equal(manifest.content_scripts.length, 1);
  const { world = "ISOLATED", all_frames = false, run_at = "document_idle", ...rest } = contentScript;
  assert.equal(world, "ISOLATED");
  assert.equal(all_frames, false);
  assert.equal(run_at, "document_idle");
  // Exact match also rejects additions such as match_about_blank.
  assert.deepEqual(rest, { matches: ["https://www.youtube.com/*"], js: ["content.js"] });
});

test("action has no popup and the worker is a classic script", () => {
  assert.deepEqual(Object.keys(manifest.action), ["default_title"]);
  assert.deepEqual(manifest.background, { service_worker: "service-worker.js" });
});

test("output holds exactly the manifest and the scripts it references", async () => {
  assert.deepEqual((await readdir(dist)).sort(), ["manifest.json", ...scripts].sort());
});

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

// Synthetic smoke tests: a stubbed chrome object, not a browser.
const runtime = { getManifest: () => manifest };

test("content bundle runs and reports its version", async () => {
  const messages = [];
  vm.runInNewContext(await read(contentScript.js[0]), {
    chrome: { runtime },
    console: { debug: (message) => messages.push(message) },
  });
  assert.deepEqual(messages, [`[FVAO] content script ${manifest.version} loaded`]);
});

test("worker bundle registers an install listener that reports the version", async () => {
  const messages = [];
  const listeners = [];
  vm.runInNewContext(await read(manifest.background.service_worker), {
    chrome: { runtime: { ...runtime, onInstalled: { addListener: (fn) => listeners.push(fn) } } },
    console: { info: (message) => messages.push(message) },
  });
  assert.equal(listeners.length, 1);
  listeners[0]({ reason: "install" });
  assert.deepEqual(messages, [`[FVAO] version ${manifest.version} installed (install)`]);
});

for (const [name, stage] of [
  [contentScript.js[0], "content startup"],
  [manifest.background.service_worker, "worker startup"],
]) {
  test(`${name} surfaces a startup failure with its stage and cause`, async () => {
    const code = await read(name);
    assert.throws(
      () => vm.runInNewContext(code, { chrome: {}, console: {} }),
      (error) => error.message.startsWith(`[FVAO] ${stage} failed: `) && error.cause?.name === "TypeError",
    );
  });
}

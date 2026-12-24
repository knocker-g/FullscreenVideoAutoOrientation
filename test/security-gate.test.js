import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

async function readScripts(dir) {
  const entries = await readdir(path.join(root, dir), { recursive: true, withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith(".js"));
  return Promise.all(
    files.map(async ({ parentPath, name }) => ({
      name: path.relative(root, path.join(parentPath, name)),
      code: await readFile(path.join(parentPath, name), "utf8"),
    })),
  );
}

const targets = { source: await readScripts("src"), dist: await readScripts("dist/chromium") };

// [item, forbidden pattern, a sample that must be caught so that the pattern is known to work]
const RULES = [
  ["site-specific handling", /youtube|\bhost(?:name)?\b|\borigin\b/i, "location.hostname"],
  ["YouTube internal API", /youtubei|innertube|ytcfg|ytInitial|movie_player/i, 'post("/youtubei/v1/player")'],
  ["YouTube-specific class or id", /\bytd?-|\bytp-|html5-|getElementById|getElementsBy|\.className|classList/, 'find(".ytp-button")'],
  ["network access", /\bfetch\b|XMLHttpRequest|WebSocket|WebTransport|EventSource|sendBeacon|RTCPeerConnection/, "fetch(x)"],
  ["request or response interception", /webRequest|declarativeNetRequest|\bdebugger\b|respondWith|\.prototype\b/, "chrome.webRequest.onBeforeRequest"],
  ["cookies or credentials", /cookie|authorization|credential|password|chrome\.identity|localStorage|sessionStorage|indexedDB/i, "document.cookie"],
  ["client identity spoofing", /userAgent|\bnavigator\b/, "navigator.userAgent"],
  ["polling, timers or animation loops", /setInterval|setTimeout|requestAnimationFrame|requestIdleCallback|chrome\.alarms|\bwhile\s*\(/, "setInterval(f)"],
  ["continuous observers", /\w+Observer\b/, "new MutationObserver(f)"],
  ["dynamic or remote code", /\beval\b|\bFunction\s*\(|\bimport\s*\(|importScripts|innerHTML|createElement|executeScript|https?:/, "eval(x)"],
  ["telemetry or analytics", /telemetry|analytics|gtag|sentry/i, "gtag('event')"],
  ["extension messaging or MAIN world", /sendMessage|postMessage|onMessage|\.connect\b|["']MAIN["']/, "chrome.runtime.sendMessage(x)"],
  ["access to frames or shadow trees", /contentDocument|contentWindow|\.frames\b|shadowRoot|composedPath/, "frame.contentDocument"],
  ["routine logging or error text", /console\.(?!warn\b)|\.message\b|\.stack\b|\bcause: error\b/, "console.info(error.message)"],
  ["page URL or title", /currentSrc|\.src\b|\blocation\b|baseURI|document\.(title|URL)|textContent|innerText/, "video.currentSrc"],
];

for (const [item, pattern, sample] of RULES) {
  test(`no ${item}`, () => {
    assert.match(sample, pattern);
    for (const [kind, files] of Object.entries(targets)) {
      assert.ok(files.length > 0, `no ${kind} files were scanned`);
      for (const { name, code } of files) assert.doesNotMatch(code, pattern, name);
    }
  });
}

test("the only DOM query is for video elements", () => {
  for (const files of Object.values(targets)) {
    const queries = files.flatMap(({ code }) =>
      [...code.matchAll(/\b(?:querySelector(?:All)?|matches|closest)\(([^)]*)\)/g)].map((match) => match[1]),
    );
    assert.deepEqual(queries, ['"video"', '"video"']);
  }
});

test("the console is written in one place", () => {
  for (const files of Object.values(targets)) {
    const uses = files.filter(({ name }) => !name.endsWith("diagnostics.js")).flatMap(({ code }) => code.match(/\bconsole\b/g) ?? []);
    // Each bundle contains the one use of diagnostics.js.
    assert.equal(uses.length, files === targets.dist ? files.length : 0);
  }
});

test("only the approved extension APIs are used", () => {
  for (const files of Object.values(targets)) {
    const used = files.flatMap(({ code }) => code.match(/\bchrome\.\w+(?:\.\w+)?/g) ?? []);
    assert.deepEqual([...new Set(used)].sort(), [
      "chrome.action.onClicked",
      "chrome.action.setBadgeBackgroundColor",
      "chrome.action.setBadgeText",
      "chrome.action.setBadgeTextColor",
      "chrome.action.setIcon",
      "chrome.runtime.onInstalled",
      "chrome.runtime.onStartup",
      "chrome.storage.local",
      "chrome.storage.onChanged",
    ]);
  }
});

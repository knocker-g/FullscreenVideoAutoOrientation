// Hand-written stand-ins for browser objects. They show our logic, not browser behaviour.
import { setImmediate } from "node:timers/promises";

/** Lets every already resolved promise chain finish. */
export const flush = () => setImmediate();

export const createDeferred = () => Promise.withResolvers();

function createEvent() {
  const listeners = [];
  return {
    listeners,
    addListener: (listener) => listeners.push(listener),
    emit: (...args) => listeners.forEach((listener) => listener(...args)),
  };
}

export function createVideo({ width = 1920, height = 1080, ...properties } = {}) {
  return {
    localName: "video",
    paused: false,
    ended: false,
    videoWidth: width,
    videoHeight: height,
    matches: (selector) => selector === "video",
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, bottom: 800, width: 400, height: 800 }),
    ...properties,
  };
}

/** A video that counts how often it is measured and can fail at the measurements in `failAt`. */
export function createMeasuredVideo({ failAt = [], ...properties } = {}) {
  const video = createVideo(properties);
  const { getBoundingClientRect } = video;
  return Object.assign(video, {
    measurements: 0,
    getBoundingClientRect() {
      if (failAt.includes(++video.measurements)) throw new Error("cannot measure https://example.test/private");
      return getBoundingClientRect();
    },
  });
}

/** A document and screen. `calls` records lock/unlock; `lock` decides each request's result. */
export function createBrowser({ lock = () => Promise.resolve(), unlock = () => {}, orientation } = {}) {
  const calls = [];
  const listeners = [];
  const document = {
    fullscreenElement: null,
    addEventListener: (type, listener) => type === "fullscreenchange" && listeners.push(listener),
  };
  const dispatch = (event) => listeners.forEach((listener) => listener(event));
  return {
    calls,
    document,
    dispatch,
    screen: {
      width: 1080,
      height: 2400,
      orientation: orientation ?? {
        lock(target) {
          calls.push(`lock ${target}`);
          return lock(target);
        },
        unlock() {
          calls.push("unlock");
          return unlock();
        },
      },
    },
    change(element) {
      document.fullscreenElement = element;
      dispatch({ isTrusted: true });
    },
  };
}

/** Extension APIs. `fail` may name toolbar methods to reject; `get`/`set` replace storage calls. */
export function createChrome({ stored = {}, get, set, fail = new Set(), textColor = true } = {}) {
  const onChanged = createEvent();
  const toolbar = { icon: null, text: null, background: null, color: null };
  const actionCalls = [];
  const update = (name, apply) => async (details) => {
    actionCalls.push(name);
    if (fail.has(name)) throw new Error(`${name} rejected`);
    apply(details);
  };
  const chrome = {
    stored,
    toolbar,
    actionCalls,
    runtime: {
      getManifest: () => ({ version: "0.1.0" }),
      onInstalled: createEvent(),
      onStartup: createEvent(),
    },
    storage: {
      onChanged,
      local: {
        get: async (key) => (get ? get(key) : { ...chrome.stored }),
        async set(items) {
          await set?.(items);
          const oldValue = chrome.stored.enabled;
          chrome.stored = { ...chrome.stored, ...items };
          if (oldValue !== items.enabled) {
            queueMicrotask(() => onChanged.emit({ enabled: { oldValue, newValue: items.enabled } }, "local"));
          }
        },
      },
    },
    action: {
      onClicked: createEvent(),
      setIcon: update("setIcon", ({ path }) => (toolbar.icon = path[16])),
      setBadgeText: update("setBadgeText", ({ text }) => (toolbar.text = text)),
      setBadgeBackgroundColor: update("setBadgeBackgroundColor", ({ color }) => (toolbar.background = color)),
      ...(textColor && {
        setBadgeTextColor: update("setBadgeTextColor", ({ color }) => (toolbar.color = color)),
      }),
    },
  };
  return chrome;
}

/** Captures console output for one test. */
export function captureConsole(t) {
  const entries = [];
  t.mock.method(console, "info", (message) => entries.push(`info ${message}`));
  t.mock.method(console, "warn", (message) => entries.push(`warn ${message}`));
  return {
    entries,
    has: (text) => entries.some((entry) => entry.includes(text)),
    warnings: () => entries.filter((entry) => entry.startsWith("warn")),
  };
}

const toRect = ([left, top, right, bottom]) => ({ left, top, right, bottom, width: right - left, height: bottom - top });

/**
 * Values read on Quetta for Android when the page root was fullscreen: the root had no
 * height, although the playing video was visible in the viewport.
 */
export const DEVICE = {
  root: [0, 0, 411.4, 0],
  viewport: { innerWidth: 411, innerHeight: 923 },
  screen: { width: 412, height: 924 },
  video: { width: 854, height: 480 },
  firstRect: [0, 60, 411, 291],
  nextRect: [0, 60, 411, 292],
};

/** A video at a given place; other properties are those of createVideo. */
export const createVideoAt = (rect, properties) =>
  createVideo({ ...DEVICE.video, getBoundingClientRect: () => toRect(rect), ...properties });

/** Makes `document` contain a root element with the given rectangle and videos. */
export function createRoot(document, videos, { rect = DEVICE.root, viewport = DEVICE.viewport } = {}) {
  document.defaultView = viewport;
  document.documentElement = {
    localName: "html",
    ownerDocument: document,
    matches: () => false,
    querySelectorAll: () => videos,
    getBoundingClientRect: () => toRect(rect),
  };
  return document.documentElement;
}

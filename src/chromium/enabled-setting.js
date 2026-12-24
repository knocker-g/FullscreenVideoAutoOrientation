import { classifyError, logFailure } from "./diagnostics.js";

const KEY = "enabled";

/** Only a stored `false` turns the extension off; missing or malformed values mean on. */
const toEnabled = (value) => value !== false;

/**
 * Reads the setting. `source` is "stored", "missing", "invalid" or "failed", so that
 * callers can tell an absent key from a failed read. Never rejects.
 */
export async function readEnabled() {
  try {
    const items = await chrome.storage.local.get(KEY);
    const value = items[KEY];
    const source =
      value === undefined ? "missing" : typeof value === "boolean" ? "stored" : "invalid";
    return { enabled: toEnabled(value), source };
  } catch (error) {
    logFailure("setting read failed", { cause: classifyError(error) });
    return { enabled: true, source: "failed" };
  }
}

export async function writeEnabled(enabled) {
  await chrome.storage.local.set({ [KEY]: enabled });
}

/** Calls listener({ previous, enabled }) when the setting changes in local storage. */
export function onEnabledChanged(listener) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !(KEY in changes)) return;
    const { oldValue, newValue } = changes[KEY];
    listener({ previous: toEnabled(oldValue), enabled: toEnabled(newValue) });
  });
}

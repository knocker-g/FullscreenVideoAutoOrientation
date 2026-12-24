import { describeError, logFailure, logInfo } from "./diagnostics.js";
import { readEnabled, writeEnabled } from "./enabled-setting.js";

const SIZES = [16, 32, 48, 128];
const iconPaths = (suffix) =>
  Object.fromEntries(SIZES.map((size) => [size, `icons/icon${size}${suffix}.png`]));
const ON_ICONS = iconPaths("");
const OFF_ICONS = iconPaths("_off");

/**
 * Keeps the toolbar action in step with the stored setting. Tasks run one at a time
 * and each reads storage again, so quick clicks all count and an old read cannot
 * overwrite a newer state.
 */
export function createActionController() {
  let known = null; // last value seen; used only when a read fails
  let shown = null; // value the toolbar shows completely, or null if unsure
  let queue = Promise.resolve();

  function enqueue(name, task) {
    queue = queue.then(task).catch((error) => logFailure(`${name} failed`, describeError(error)));
    return queue;
  }

  async function read() {
    const result = await readEnabled();
    if (result.source === "failed") return { ...result, enabled: known ?? result.enabled };
    known = result.enabled;
    return result;
  }

  async function show(enabled) {
    if (shown === enabled) return;
    shown = null;
    const steps = [
      ["icon", () => chrome.action.setIcon({ path: enabled ? ON_ICONS : OFF_ICONS })],
      ["badge text", () => chrome.action.setBadgeText({ text: enabled ? "" : "OFF" })],
    ];
    if (!enabled) {
      steps.push([
        "badge background",
        () => chrome.action.setBadgeBackgroundColor({ color: "#D92D20" }),
      ]);
      // Added in Chrome 110; older browsers choose a contrasting colour themselves.
      if (typeof chrome.action.setBadgeTextColor === "function") {
        steps.push(["badge text color", () => chrome.action.setBadgeTextColor({ color: "#FFFFFF" })]);
      }
    }
    let isComplete = true;
    for (const [step, run] of steps) {
      try {
        await run();
      } catch (error) {
        isComplete = false;
        logFailure("toolbar update failed", { step, enabled, ...describeError(error) });
      }
    }
    if (isComplete) {
      shown = enabled;
      logInfo("toolbar updated", { enabled });
    }
  }

  async function sync() {
    const { enabled } = await read();
    await show(enabled);
  }

  return {
    sync: () => enqueue("toolbar sync", sync),

    handleEnabledChange({ enabled }) {
      known = enabled;
      return enqueue("toolbar sync", sync);
    },

    /** Stores the default on first install only; a failed read is not a missing key. */
    install: () =>
      enqueue("install", async () => {
        const { source } = await read();
        if (source === "missing") {
          await writeEnabled(true);
          logInfo("default setting stored", { enabled: true });
        }
      }),

    toggle: () =>
      enqueue("toggle", async () => {
        const { enabled, source } = await read();
        const next = !enabled;
        try {
          await writeEnabled(next);
          known = next;
          logInfo(next ? "enabled" : "disabled", { source: "toolbar", previous: source });
        } catch (error) {
          logFailure("setting write failed", { requested: next, ...describeError(error) });
        }
        await sync();
      }),
  };
}

import { logInfo } from "./diagnostics.js";
import { onEnabledChanged, readEnabled } from "./enabled-setting.js";
import { createOrientationController } from "./orientation-controller.js";
import { runStage } from "./run-stage.js";

runStage("content startup", () => {
  const { version } = chrome.runtime.getManifest();
  const controller = createOrientationController({ document, screen });

  // Listeners come first so that nothing is missed while the setting is being read.
  onEnabledChanged(controller.handleEnabledChange);
  document.addEventListener("fullscreenchange", (event) => {
    // Events dispatched by page scripts do not mean that fullscreen changed.
    if (event.isTrusted) controller.handleFullscreenChange();
  });
  readEnabled().then(controller.initialize);

  logInfo("content script loaded", {
    version,
    canLock: typeof screen.orientation?.lock === "function",
    canUnlock: typeof screen.orientation?.unlock === "function",
  });
});

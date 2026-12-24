import { createActionController } from "./action-controller.js";
import { logInfo } from "./diagnostics.js";
import { onEnabledChanged } from "./enabled-setting.js";
import { runStage } from "./run-stage.js";

runStage("worker startup", () => {
  const { version } = chrome.runtime.getManifest();
  const action = createActionController();

  // Registered synchronously so that the event that woke the worker is delivered.
  chrome.action.onClicked.addListener(action.toggle);
  chrome.runtime.onInstalled.addListener(({ reason }) => {
    logInfo("installed", { version, reason });
    if (reason === "install") action.install();
  });
  // Wakes the worker when the browser starts, because the toolbar state is not persistent.
  chrome.runtime.onStartup.addListener(action.sync);
  onEnabledChanged(action.handleEnabledChange);

  action.sync();
});

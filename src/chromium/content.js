import { runStage } from "./run-stage.js";

runStage("content startup", () => {
  const { version } = chrome.runtime.getManifest();
  console.debug(`[FVAO] content script ${version} loaded`);
});

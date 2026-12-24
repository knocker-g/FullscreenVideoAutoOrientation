import { runStage } from "./run-stage.js";

runStage("worker startup", () => {
  chrome.runtime.onInstalled.addListener(({ reason }) => {
    const { version } = chrome.runtime.getManifest();
    console.info(`[FVAO] version ${version} installed (${reason})`);
  });
});

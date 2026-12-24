import { computeOrientationAreas, decideOrientation } from "../core/orientation-policy.js";
import { selectPrimaryVideo } from "../core/video-selection.js";
import { describeError, logFailure, logInfo } from "./diagnostics.js";
import { snapshotVideos } from "./video-snapshot.js";

/**
 * Locks the orientation once per fullscreen session and releases it on exit or when
 * the extension is turned off. A session is one ENTER, so leaving and re-entering
 * with the same element makes a new one.
 */
export function createOrientationController({ document, screen }) {
  let isReady = false; // the first read has ended; nothing is locked or unlocked before that
  let enabled = null; // latest known setting; a change can set it before the first read ends
  let session = null; // the latest ENTER that may still be controlled
  let lastSessionId = 0;
  let mayHoldLock = false;

  function unlock(reason) {
    logInfo("unlock requested", { reason });
    if (typeof screen.orientation?.unlock !== "function") {
      logFailure("unlock unavailable");
      return;
    }
    try {
      screen.orientation.unlock();
      mayHoldLock = false;
      logInfo("unlock done");
    } catch (error) {
      logFailure("unlock failed", describeError(error));
    }
  }

  function lock(target, id) {
    if (typeof screen.orientation?.lock !== "function") {
      logFailure("lock unavailable", { session: id });
      return;
    }
    logInfo("lock requested", { session: id, target });
    let result;
    try {
      result = screen.orientation.lock(target);
    } catch (error) {
      logFailure("lock threw", { session: id, ...describeError(error) });
      return;
    }
    mayHoldLock = true;
    // The outcome is only logged: it may arrive after a newer session has started.
    Promise.resolve(result).then(
      () => logInfo("lock resolved", { session: id, stale: session?.id !== id }),
      (error) => {
        const details = { session: id, stale: session?.id !== id, ...describeError(error) };
        // A later lock or unlock cancels a pending request; that is not a failure.
        if (error?.name === "AbortError") logInfo("lock cancelled", details);
        else logFailure("lock rejected", details);
      },
    );
  }

  /** Throws if the page cannot be read; `entered.stage` then tells how far it got. */
  function chooseTarget(entered) {
    const { id } = entered;
    entered.stage = "measurement";
    const { candidates, rects, bounds } = snapshotVideos(entered.element);
    entered.stage = "selection";
    logInfo("bounds measured", {
      session: id,
      source: bounds.source,
      measured: bounds.measured,
      used: { width: bounds.rect.width, height: bounds.rect.height },
    });
    logInfo("videos found", { session: id, count: candidates.length });
    const selected = selectPrimaryVideo(candidates);
    if (selected === null) {
      logInfo("no target", { session: id, reason: "no usable video" });
      return null;
    }
    const { id: video, ...properties } = selected;
    const { left, top, width, height } = rects.get(video);
    logInfo("video selected", {
      session: id,
      video,
      ...properties,
      rect: { left, top, width, height },
    });

    entered.stage = "decision";
    const { width: screenWidth, height: screenHeight } = screen;
    const dimensions = [selected.videoWidth, selected.videoHeight, screenWidth, screenHeight];
    const areas = computeOrientationAreas(...dimensions);
    logInfo("areas compared", { session: id, screenWidth, screenHeight, ...areas });
    const target = decideOrientation(...dimensions);
    if (target === null) {
      const reason = areas === null ? "invalid dimensions" : "gain below threshold";
      logInfo("no target", { session: id, reason });
    }
    return target;
  }

  function control(entered) {
    if (document.fullscreenElement !== entered.element) {
      logInfo("enter discarded", { session: entered.id, reason: "stale" });
      return;
    }
    let target = null;
    try {
      target = chooseTarget(entered);
    } catch (error) {
      const { id, stage } = entered;
      logFailure("evaluation failed", { session: id, stage, ...describeError(error) });
    }
    if (target !== null) lock(target, entered.id);
    // Fullscreen can move to another element without an exit in between.
    else if (mayHoldLock) unlock("previous session replaced");
  }

  function handleEnter(element) {
    session = { id: ++lastSessionId, element };
    logInfo("fullscreen enter", { session: session.id, element: element.localName });
    if (!isReady) {
      logInfo("enter waiting", { session: session.id, reason: "setting not read yet" });
    } else if (enabled) {
      control(session);
    } else {
      logInfo("enter ignored", { session: session.id, reason: "disabled" });
      session = null;
    }
  }

  function handleExit() {
    logInfo("fullscreen exit", { session: session?.id ?? null, enabled });
    session = null;
    if (isReady && enabled) unlock("fullscreen exit");
  }

  return {
    /** Every fullscreenchange is a transition, even if the element is the same as before. */
    handleFullscreenChange() {
      const element = document.fullscreenElement;
      if (element) handleEnter(element);
      else handleExit();
    },

    /** Ends the wait for the first read, whose value counts only if no change came first. */
    initialize({ enabled: stored, source }) {
      if (isReady) return;
      isReady = true;
      if (enabled === null) {
        enabled = stored;
        logInfo(enabled ? "enabled" : "disabled", { source });
      } else {
        logInfo("setting read ignored", { reason: "a newer change was received", enabled });
      }
      if (!enabled) session = null;
      else if (session !== null) control(session);
    },

    handleEnabledChange({ previous, enabled: next }) {
      const wasEnabled = enabled ?? previous;
      enabled = next;
      logInfo(enabled ? "enabled" : "disabled", { source: "change", isReady });
      // Turning off ends the session, and turning on does not revive an ENTER made while off.
      if (!wasEnabled || !enabled) session = null;
      if (isReady && wasEnabled && !enabled && (document.fullscreenElement || mayHoldLock)) {
        unlock("disabled during fullscreen");
      }
    },
  };
}

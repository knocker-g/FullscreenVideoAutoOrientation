import { computeOrientationAreas, decideOrientation } from "../core/orientation-policy.js";
import { selectPrimaryVideo } from "../core/video-selection.js";
import { describeError, logFailure, logInfo } from "./diagnostics.js";
import { snapshotVideos } from "./video-snapshot.js";

function describeRect(element) {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { left, top, width, height };
}

/**
 * Locks the orientation once per fullscreen session and releases it on exit or when
 * the extension is turned off. A session is one ENTER, so leaving and re-entering
 * with the same element makes a new one.
 */
export function createOrientationController({ document, screen }) {
  let enabled = null; // null until the setting is known; nothing is controlled before that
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

  function chooseTarget({ id, element }) {
    const { candidates, videos } = snapshotVideos(element);
    logInfo("videos found", { session: id, count: candidates.length });
    const selected = selectPrimaryVideo(candidates);
    if (selected === null) {
      logInfo("no target", { session: id, reason: "no usable video" });
      return null;
    }
    const { id: video, ...properties } = selected;
    logInfo("video selected", {
      session: id,
      video,
      ...properties,
      rect: describeRect(videos.get(video)),
    });

    const dimensions = [selected.videoWidth, selected.videoHeight, screen.width, screen.height];
    const areas = computeOrientationAreas(...dimensions);
    logInfo("areas compared", {
      session: id,
      screenWidth: screen.width,
      screenHeight: screen.height,
      ...areas,
    });
    const target = decideOrientation(...dimensions);
    if (target === null) {
      const reason = areas === null ? "invalid dimensions" : "gain below threshold";
      logInfo("no target", { session: id, reason });
    }
    return target;
  }

  function control(entered) {
    entered.isEvaluated = true;
    if (document.fullscreenElement !== entered.element) {
      logInfo("enter discarded", { session: entered.id, reason: "stale" });
      return;
    }
    let target = null;
    try {
      target = chooseTarget(entered);
    } catch (error) {
      logFailure("evaluation failed", { session: entered.id, ...describeError(error) });
    }
    if (target !== null) lock(target, entered.id);
    // Fullscreen can move to another element without an exit in between.
    else if (mayHoldLock) unlock("previous session replaced");
  }

  function handleEnter(element) {
    session = { id: ++lastSessionId, element, isEvaluated: false };
    logInfo("fullscreen enter", {
      session: session.id,
      element: element.localName,
      rect: describeRect(element),
    });
    if (enabled === null) {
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
    if (enabled) unlock("fullscreen exit");
  }

  function resumeWaitingEnter() {
    if (session !== null && !session.isEvaluated) control(session);
  }

  return {
    /** Every fullscreenchange is a transition, even if the element is the same as before. */
    handleFullscreenChange() {
      const element = document.fullscreenElement;
      if (element) handleEnter(element);
      else handleExit();
    },

    /** Applies the first read, unless a change notification has already overtaken it. */
    initialize({ enabled: stored, source }) {
      if (enabled !== null) {
        logInfo("setting read ignored", { reason: "a newer change was received" });
        return;
      }
      enabled = stored;
      logInfo(enabled ? "enabled" : "disabled", { source });
      if (enabled) resumeWaitingEnter();
      else session = null;
    },

    handleEnabledChange({ previous, enabled: next }) {
      const wasEnabled = enabled ?? previous;
      enabled = next;
      logInfo(enabled ? "enabled" : "disabled", { source: "change" });
      if (!enabled) {
        session = null;
        if (wasEnabled && (document.fullscreenElement || mayHoldLock)) {
          unlock("disabled during fullscreen");
        }
      } else if (wasEnabled) {
        resumeWaitingEnter();
      } else {
        // An ENTER made while the extension was off stays uncontrolled.
        session = null;
      }
    },
  };
}

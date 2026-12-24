import { decideOrientation } from "../core/orientation-policy.js";
import { selectPrimaryVideo } from "../core/video-selection.js";
import { classifyError, logFailure } from "./diagnostics.js";
import { snapshotVideos } from "./video-snapshot.js";

/**
 * Locks the orientation once per fullscreen session and releases it on exit or when
 * the extension is turned off. A session is one ENTER, so leaving and re-entering
 * with the same element makes a new one.
 *
 * Only the extension's own requests are ever released. On pages where it requested nothing,
 * or where its request failed, an unlock could undo a lock made by the page itself.
 */
export function createOrientationController({ document, screen }) {
  let isReady = false; // the first read has ended; nothing is locked before that
  let enabled = null; // latest known setting; a change can set it before the first read ends
  let session = null; // the latest ENTER that may still be controlled
  let lastSessionId = 0;
  let lastRequest = null;
  // Own requests that are pending or were granted and have not been released. There can be
  // several, because a granted lock stays in force until a newer request is granted.
  const requests = new Set();

  /** Releases our lock, pending or granted; does nothing if there is none. */
  function release() {
    if (requests.size === 0) return;
    if (typeof screen.orientation?.unlock !== "function") {
      logFailure("unlock unavailable");
      return;
    }
    try {
      screen.orientation.unlock();
      requests.clear();
    } catch (error) {
      // The requests are kept, so that the next exit tries again.
      logFailure("unlock failed", { cause: classifyError(error) });
    }
  }

  function handleRejection(request, error) {
    // A later lock or unlock cancels a pending request; that is not a failure.
    if (error?.name !== "AbortError") {
      logFailure("lock rejected", { session: request.session, cause: classifyError(error) });
    }
    // Nothing to do for a request that was released, or that a newer one has followed.
    if (requests.delete(request) && request === lastRequest) release();
  }

  function lock(target, id) {
    if (typeof screen.orientation?.lock !== "function") {
      logFailure("lock unavailable", { session: id });
      release();
      return;
    }
    let result;
    try {
      result = screen.orientation.lock(target);
    } catch (error) {
      logFailure("lock threw", { session: id, cause: classifyError(error) });
      release();
      return;
    }
    const request = { session: id };
    lastRequest = request;
    requests.add(request);
    Promise.resolve(result).catch((error) => handleRejection(request, error));
  }

  /** Throws if the page cannot be read; `entered.stage` then tells how far it got. */
  function chooseTarget(entered) {
    entered.stage = "measurement";
    const { candidates } = snapshotVideos(entered.element);
    entered.stage = "selection";
    const selected = selectPrimaryVideo(candidates);
    if (selected === null) return null;
    entered.stage = "decision";
    return decideOrientation(selected.videoWidth, selected.videoHeight, screen.width, screen.height);
  }

  function control(entered) {
    // Fullscreen may have moved on already, with its event still to come.
    if (document.fullscreenElement !== entered.element) return;
    let target = null;
    try {
      target = chooseTarget(entered);
    } catch (error) {
      const { id, stage } = entered;
      logFailure("evaluation failed", { session: id, stage, cause: classifyError(error) });
    }
    if (target !== null) lock(target, entered.id);
    // Fullscreen can move to another element without an exit in between.
    else release();
  }

  function handleEnter(element) {
    session = { id: ++lastSessionId, element };
    if (!isReady) return; // initialize() controls it
    if (enabled) control(session);
    else session = null;
  }

  function handleExit() {
    session = null;
    release();
  }

  return {
    /** Every fullscreenchange is a transition, even if the element is the same as before. */
    handleFullscreenChange() {
      const element = document.fullscreenElement;
      if (element) handleEnter(element);
      else handleExit();
    },

    /** Ends the wait for the first read, whose value counts only if no change came first. */
    initialize({ enabled: stored }) {
      if (isReady) return;
      isReady = true;
      enabled ??= stored;
      if (!enabled) session = null;
      else if (session !== null) control(session);
    },

    handleEnabledChange({ previous, enabled: next }) {
      const wasEnabled = enabled ?? previous;
      enabled = next;
      // Turning off ends the session, and turning on does not revive an ENTER made while off.
      if (!wasEnabled || !enabled) session = null;
      if (wasEnabled && !enabled) release();
    },
  };
}

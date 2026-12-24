import { isPositiveFinite } from "./positive-finite.js";

/** Area shared by two { left, top, right, bottom } rectangles; 0 if they only touch or are apart. */
export function computeIntersectionArea(a, b) {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return Math.max(0, width) * Math.max(0, height);
}

function isUsable({ visibleArea, videoWidth, videoHeight }) {
  return [visibleArea, videoWidth, videoHeight].every(isPositiveFinite);
}

function largest(candidates) {
  // The strict comparison keeps the earlier candidate when areas are equal.
  return candidates.reduce(
    (best, candidate) =>
      best === null || candidate.visibleArea > best.visibleArea ? candidate : best,
    null,
  );
}

/**
 * Picks the main video from { id, paused, ended, visibleArea, videoWidth, videoHeight }
 * candidates: the largest playing one, otherwise the largest of the rest.
 * Returns the chosen candidate, or null when none is usable.
 */
export function selectPrimaryVideo(candidates) {
  const usable = candidates.filter(isUsable);
  return largest(usable.filter(({ paused, ended }) => !paused && !ended)) ?? largest(usable);
}

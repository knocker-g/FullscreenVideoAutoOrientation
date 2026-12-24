import { isPositiveFinite } from "../core/positive-finite.js";
import { computeIntersectionArea } from "../core/video-selection.js";

/**
 * Rectangle in which videos count as visible: that of the fullscreen element, with one
 * exception. When the page root is fullscreen it can report a width but no height while its
 * videos are on screen (seen on Quetta for Android), so the viewport it fills is used then.
 */
function measureBounds(element) {
  const rect = element.getBoundingClientRect();
  const { left, top, right, bottom, width, height } = rect;
  const own = { source: "element", rect };

  const isFinite = [left, top, right, bottom, width, height].every(Number.isFinite);
  if (!isFinite || width <= 0 || height !== 0) return own;
  const { ownerDocument } = element;
  if (element !== ownerDocument.documentElement || element !== ownerDocument.fullscreenElement) {
    return own;
  }
  const { innerWidth, innerHeight } = ownerDocument.defaultView;
  if (![innerWidth, innerHeight].every(isPositiveFinite)) return own;
  return {
    source: "viewport",
    rect: { left: 0, top: 0, right: innerWidth, bottom: innerHeight, width: innerWidth, height: innerHeight },
  };
}

/**
 * Reads the videos of a fullscreen element into plain candidates for the core.
 * `videos` maps each candidate id to its element, and `bounds` tells which rectangle they
 * were compared with. Everything is measured once, here.
 * Descendants inside iframes and shadow trees are not searched.
 */
export function snapshotVideos(fullscreenElement) {
  const elements = fullscreenElement.matches("video")
    ? [fullscreenElement]
    : [...fullscreenElement.querySelectorAll("video")];
  const bounds = measureBounds(fullscreenElement);
  const videos = new Map(elements.entries());
  const candidates = elements.map((video, id) => ({
    id,
    paused: video.paused,
    ended: video.ended,
    visibleArea: computeIntersectionArea(video.getBoundingClientRect(), bounds.rect),
    videoWidth: video.videoWidth,
    videoHeight: video.videoHeight,
  }));
  return { candidates, videos, bounds };
}

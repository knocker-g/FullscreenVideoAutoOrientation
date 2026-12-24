import { computeIntersectionArea } from "../core/video-selection.js";

/**
 * Reads the videos of a fullscreen element into plain candidates for the core.
 * `videos` maps each candidate id back to its element. Descendants inside iframes
 * and shadow trees are not searched.
 */
export function snapshotVideos(fullscreenElement) {
  const elements = fullscreenElement.matches("video")
    ? [fullscreenElement]
    : [...fullscreenElement.querySelectorAll("video")];
  const fullscreenRect = fullscreenElement.getBoundingClientRect();
  const videos = new Map(elements.entries());
  const candidates = elements.map((video, id) => ({
    id,
    paused: video.paused,
    ended: video.ended,
    visibleArea: computeIntersectionArea(video.getBoundingClientRect(), fullscreenRect),
    videoWidth: video.videoWidth,
    videoHeight: video.videoHeight,
  }));
  return { candidates, videos };
}

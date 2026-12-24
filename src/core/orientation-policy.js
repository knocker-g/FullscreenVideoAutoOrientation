import { isPositiveFinite } from "./positive-finite.js";

/** Largest size of a video inside a box with its aspect ratio kept, or null for invalid input. */
export function computeContainFit(videoWidth, videoHeight, boxWidth, boxHeight) {
  if (![videoWidth, videoHeight, boxWidth, boxHeight].every(isPositiveFinite)) return null;
  const scale = Math.min(boxWidth / videoWidth, boxHeight / videoHeight);
  const width = videoWidth * scale;
  const height = videoHeight * scale;
  const area = width * height;
  // Extreme but finite input can still overflow or underflow.
  return isPositiveFinite(area) ? { width, height, area } : null;
}

/** Compares the video area in both orientations, whichever way round the screen is reported. */
export function computeOrientationAreas(videoWidth, videoHeight, screenWidth, screenHeight) {
  // Checked before Math.min/max, which would coerce strings and throw on BigInt.
  if (![screenWidth, screenHeight].every(isPositiveFinite)) return null;
  const shortSide = Math.min(screenWidth, screenHeight);
  const longSide = Math.max(screenWidth, screenHeight);
  const portrait = computeContainFit(videoWidth, videoHeight, shortSide, longSide);
  const landscape = computeContainFit(videoWidth, videoHeight, longSide, shortSide);
  if (portrait === null || landscape === null) return null;
  return {
    shortSide,
    longSide,
    portraitArea: portrait.area,
    landscapeArea: landscape.area,
    landscapeToPortraitRatio: landscape.area / portrait.area,
    portraitToLandscapeRatio: portrait.area / landscape.area,
  };
}

/**
 * Returns "landscape" or "portrait" when that orientation shows the video at least
 * `threshold` times larger, or null when the gain is too small or the input is invalid.
 */
export function decideOrientation(
  videoWidth,
  videoHeight,
  screenWidth,
  screenHeight,
  threshold = 1.1,
) {
  if (!Number.isFinite(threshold) || threshold <= 1) return null;
  const areas = computeOrientationAreas(videoWidth, videoHeight, screenWidth, screenHeight);
  if (areas === null) return null;
  if (areas.landscapeToPortraitRatio >= threshold) return "landscape";
  if (areas.portraitToLandscapeRatio >= threshold) return "portrait";
  return null;
}

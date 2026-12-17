export interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

export type Placement =
  | { mode: "fixed-viewport"; top: number; left: number; width: number; height: number }
  | { mode: "absolute-percent"; top: number; left: number; width: number; height: number }
  | { mode: "absolute-fill" };

const MIN_PLAYER = 160;
const COLLAPSED_VIDEO = 80;

/**
 * Windowed playback pins the overlay to the video rectangle in the viewport.
 * A fullscreen container is filled when the video fills it, or when the video
 * box collapses to a strip (the picture is the fullscreen element). A video
 * that is only part of that container is placed with percentages of the
 * container, so a transform on the player cannot push the lines to the top.
 */
export function placeOverlay(input: {
  video: Box;
  parentIsFullscreen: boolean;
  parent?: Box;
}): Placement {
  const video = input.video;
  if (!input.parentIsFullscreen || !input.parent) {
    return { mode: "fixed-viewport", top: video.top, left: video.left, width: video.width, height: video.height };
  }
  const parent = input.parent;
  if (parent.width < 1 || parent.height < 1 || videoFills(video, parent) || videoCollapsed(video, parent)) {
    return { mode: "absolute-fill" };
  }
  return {
    mode: "absolute-percent",
    top: ((video.top - parent.top) / parent.height) * 100,
    left: ((video.left - parent.left) / parent.width) * 100,
    width: (video.width / parent.width) * 100,
    height: (video.height / parent.height) * 100,
  };
}

function videoFills(video: Box, parent: Box): boolean {
  if (parent.height < MIN_PLAYER || parent.width < 320) return false;
  return video.height > parent.height * 0.8 && video.width > parent.width * 0.8;
}

function videoCollapsed(video: Box, parent: Box): boolean {
  if (parent.height < MIN_PLAYER || parent.width < 320) return false;
  if (video.height < COLLAPSED_VIDEO) return true;
  const fullWidth = video.width > parent.width * 0.75;
  return fullWidth && video.height < parent.height * 0.45;
}

/** Dragging down lowers the line. The result is a percent from the bottom of the player. */
export function liftAfterDrag(startLift: number, deltaY: number, height: number): number {
  if (height < COLLAPSED_VIDEO) return startLift;
  const deltaPercent = (deltaY / height) * 100;
  return clamp(startLift - deltaPercent, 0, 70);
}

export function effectiveLift(styleLift: number, nudge: number): number {
  const base = Number.isFinite(styleLift) ? styleLift : 14;
  return clamp(base + nudge, 0, 70);
}

/**
 * A nudge measured on a collapsed frame is not reused once the player has a real box.
 * A nudge measured on a real box stays, as a percent of the player.
 */
export function nudgeAfterReflow(previousHeight: number, nextHeight: number, nudge: number): number {
  const wasUsable = previousHeight >= COLLAPSED_VIDEO;
  const usable = nextHeight >= COLLAPSED_VIDEO;
  if (usable && !wasUsable) return 0;
  return nudge;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

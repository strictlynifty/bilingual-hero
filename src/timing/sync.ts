import type { Cue, SyncState } from "../shared/types.ts";
import { EMPTY_SYNC } from "../shared/types.ts";

/** Map the video clock to subtitle timestamps. */
export function subtitleClock(videoTime: number, sync: SyncState): number {
  if (sync.tap1 && sync.tap2 && sync.tap2.video !== sync.tap1.video) {
    const rate = (sync.tap2.cue - sync.tap1.cue) / (sync.tap2.video - sync.tap1.video);
    const mapped = sync.tap1.cue + rate * (videoTime - sync.tap1.video);
    return mapped - sync.offset;
  }
  return videoTime - sync.offset;
}

/** Inverse of subtitleClock, used when a fullscreen video can only show native cues. */
export function videoTimeForClock(clock: number, sync: SyncState): number {
  if (sync.tap1 && sync.tap2 && sync.tap2.video !== sync.tap1.video) {
    const rate = (sync.tap2.cue - sync.tap1.cue) / (sync.tap2.video - sync.tap1.video);
    if (rate === 0) return sync.tap1.video;
    return sync.tap1.video + (clock - sync.tap1.cue + sync.offset) / rate;
  }
  return clock + sync.offset;
}

/** One tap: the line that starts at cueStart is being spoken at videoTime. */
export function syncFromFirstTap(videoTime: number, cueStart: number): SyncState {
  return {
    offset: videoTime - cueStart,
    tap1: { video: videoTime, cue: cueStart },
  };
}

/**
 * Second tap: fit offset and drift so both lines start when they were heard.
 * The slider offset is cleared to 0 because the two points already align.
 */
export function syncFromSecondTap(current: SyncState, videoTime: number, cueStart: number): SyncState {
  if (!current.tap1) return syncFromFirstTap(videoTime, cueStart);
  if (videoTime === current.tap1.video) {
    return syncFromFirstTap(videoTime, cueStart);
  }
  return {
    offset: 0,
    tap1: current.tap1,
    tap2: { video: videoTime, cue: cueStart },
  };
}

/** Typing or sliding an offset clears drift correction. */
export function syncFromOffset(offset: number): SyncState {
  return { offset };
}

export function nudgeSync(sync: SyncState, deltaSeconds: number): SyncState {
  return { ...sync, offset: sync.offset + deltaSeconds };
}

export function activeCues(cues: Cue[], videoTime: number, sync: SyncState, hideSigns: boolean): Cue[] {
  const clock = subtitleClock(videoTime, sync);
  return cues.filter((cue) => {
    if (hideSigns && cue.sign) return false;
    return clock >= cue.start && clock < cue.end;
  });
}

export function nearbyCues(cues: Cue[], videoTime: number, sync: SyncState, hideSigns: boolean, windowSeconds = 25): Cue[] {
  const clock = subtitleClock(videoTime, sync);
  return cues.filter((cue) => {
    if (hideSigns && cue.sign) return false;
    return cue.end >= clock - windowSeconds && cue.start <= clock + windowSeconds;
  });
}

export function driftActive(sync: SyncState): boolean {
  return Boolean(sync.tap1 && sync.tap2 && sync.tap2.video !== sync.tap1.video);
}

export { EMPTY_SYNC };

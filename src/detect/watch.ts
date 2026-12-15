export interface PlaybackCue {
  /** The video rectangle is large enough to be the main player. */
  large: boolean;
  /** Unpaused, at least 3 seconds in, and at least 5 minutes long. Trailers fail this. */
  playingLong: boolean;
}

export function isBrowsePath(pathname: string): boolean {
  if (pathname === "/" || pathname === "") return true;
  return /\/(browse|search|news|store|games|juegos|tienda|videos)(\/|$)/i.test(pathname);
}

/**
 * Gate on the tab address, never the player frame's address.
 * Crunchyroll must be a /watch/ page. Other sites count when a long video
 * is actually playing, so a detail-page trailer does not.
 */
export function isWatchPage(tabUrl: string, playback: PlaybackCue): boolean {
  if (!playback.large || !playback.playingLong) return false;
  let parsed: URL;
  try {
    parsed = new URL(tabUrl);
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname;
  if (host === "crunchyroll.com" || host.endsWith(".crunchyroll.com")) {
    return /\/watch\//i.test(path);
  }
  if (isBrowsePath(path)) return false;
  return true;
}

/** Wait until the same high-confidence identity has held still, unless the host just confirmed it. */
export function readyToLoad(input: {
  force: boolean;
  ask: boolean;
  confidence: string;
  identity: string;
  stableIdentity?: string;
  stableSince?: number;
  now: number;
  playingLong: boolean;
}): boolean {
  if (input.ask || !input.playingLong) return false;
  if (input.force) return true;
  if (input.confidence !== "high") return false;
  if (input.stableIdentity !== input.identity || input.stableSince == null) return false;
  return input.now - input.stableSince >= 2800;
}

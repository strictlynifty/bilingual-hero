import type { Box } from "./placement.ts";

export const MIN_FRAME_WIDTH = 160;
export const MIN_FRAME_HEIGHT = 80;

const NETFLIX_FRAME = ".watch-video--player-view, .watch-video";
const PLAYER_FRAME = [
  NETFLIX_FRAME,
  ".html5-video-player",
  ".ytp-player-content",
  "#movie_player",
  ".VideoPlayer",
  "[class*='VideoPlayer']",
  "[data-testid='video-player']",
  ".player-container",
].join(", ");

export function rectOf(node: Element): Box {
  const rect = node.getBoundingClientRect();
  return { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
}

export function boxUsable(box: Box): boolean {
  return box.width >= MIN_FRAME_WIDTH && box.height >= MIN_FRAME_HEIGHT;
}

/** Light DOM plus open shadow roots. Closed roots stay hidden, as the page intends. */
export function collectVideos(root: ParentNode): HTMLVideoElement[] {
  const found: HTMLVideoElement[] = [];
  const visit = (node: ParentNode) => {
    let videos: NodeListOf<HTMLVideoElement>;
    try {
      videos = node.querySelectorAll("video");
    } catch {
      return;
    }
    videos.forEach((video) => found.push(video));
    let all: NodeListOf<Element>;
    try {
      all = node.querySelectorAll("*");
    } catch {
      return;
    }
    all.forEach((el) => {
      const shadow = (el as HTMLElement).shadowRoot;
      if (shadow) visit(shadow);
    });
  };
  visit(root);
  return found;
}

export function pageHostname(doc: Document = document): string {
  try {
    const host = doc.defaultView?.location?.hostname;
    if (host) return host.replace(/^www\./, "");
  } catch { /* a frame whose location cannot be read */ }
  try {
    return new URL(doc.URL).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function isNetflixPage(doc: Document = document): boolean {
  return pageHostname(doc).endsWith("netflix.com");
}

/** Closest player shell around the video, including a Netflix watch view. */
export function playerFrame(video: HTMLVideoElement): HTMLElement | null {
  const closest = closestFrame(video, isNetflixPage(video.ownerDocument) ? NETFLIX_FRAME : PLAYER_FRAME);
  if (closest) return closest;
  let node = video.parentElement;
  let best: HTMLElement | null = null;
  let hops = 0;
  const doc = video.ownerDocument;
  while (node && hops < 8 && node !== doc.body && node !== doc.documentElement) {
    const box = rectOf(node);
    if (boxUsable(box)) best = node;
    node = node.parentElement;
    hops += 1;
  }
  return best;
}

/**
 * Netflix sizes the overlay to `.watch-video` / `.watch-video--player-view`.
 * Other sites keep the video rectangle unless that box has collapsed, then
 * the surrounding player frame is used so a 2px video strip cannot hide the line.
 */
export function overlayBox(video: HTMLVideoElement): Box {
  const videoBox = rectOf(video);
  const frame = playerFrame(video);
  const frameBox = frame ? rectOf(frame) : null;
  if (isNetflixPage(video.ownerDocument) && frameBox && boxUsable(frameBox)) return frameBox;
  if (boxUsable(videoBox)) return videoBox;
  if (frameBox && boxUsable(frameBox)) return frameBox;
  let node = video.parentElement;
  while (node) {
    const box = rectOf(node);
    if (boxUsable(box)) return box;
    node = node.parentElement;
  }
  return videoBox;
}

/** A positioned Netflix player can host the overlay. Other sites stay on documentElement. */
export function overlayMountFrame(video: HTMLVideoElement): HTMLElement | null {
  if (!isNetflixPage(video.ownerDocument)) return null;
  const frame = closestFrame(video, NETFLIX_FRAME) ?? playerFrame(video);
  if (!frame) return null;
  const view = frame.ownerDocument.defaultView;
  const position = view?.getComputedStyle(frame).position;
  if (!position || position === "static") return null;
  if (!boxUsable(rectOf(frame))) return null;
  return frame;
}

export function videoScore(video: HTMLVideoElement): number {
  const rect = rectOf(video);
  const laid = Math.max(0, rect.width) * Math.max(0, rect.height);
  const frame = playerFrame(video);
  const frameBox = frame ? rectOf(frame) : null;
  const framed = frameBox ? Math.max(0, frameBox.width) * Math.max(0, frameBox.height) : 0;
  const intrinsic = Math.max(0, video.videoWidth) * Math.max(0, video.videoHeight);
  if (laid >= MIN_FRAME_WIDTH * MIN_FRAME_HEIGHT) return laid;
  return Math.max(laid, framed, intrinsic);
}

function closestFrame(video: HTMLVideoElement, selector: string): HTMLElement | null {
  try {
    const found = video.closest(selector);
    return found instanceof HTMLElement ? found : null;
  } catch {
    return null;
  }
}

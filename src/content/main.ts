import { browserApi } from "../platform/browser.ts";
import type { OverlayPayload } from "../shared/messages.ts";
import { Overlay } from "./overlay.ts";
import { watchPlayerRebuild } from "./player-watch.ts";
import { pageSignature, readPage } from "./read-page.ts";

function largeVideo(video: HTMLVideoElement | null): boolean {
  if (!video) return false;
  const rect = video.getBoundingClientRect();
  return rect.width >= 480 && rect.height >= 270;
}

function playingLong(video: HTMLVideoElement | null): boolean {
  if (!video || !largeVideo(video) || video.paused) return false;
  return Number.isFinite(video.duration) && video.duration >= 300 && video.currentTime >= 3;
}

const root = globalThis as { __bilingualHero?: boolean };
if (!root.__bilingualHero) {
  root.__bilingualHero = true;
  const browser = browserApi();
  const overlay = new Overlay();
  let lastSignature = "";
  let timer = 0;
  let settled = false;

  const publish = (force = false) => {
    const read = readPage();
    overlay.setVideo(read.video);
    const watchLike = largeVideo(read.video);
    const playing = playingLong(read.video);
    const signature = `${pageSignature(read)}|${watchLike ? "big" : "small"}|${playing ? "play" : "wait"}`;
    if (!force && signature === lastSignature && settled) return;
    lastSignature = signature;
    browser.runtime.sendMessage({
      type: "page-update",
      detection: read.detection,
      tracks: read.tracks,
      hasVideo: read.hasVideo,
      watchLike,
      playingLong: playing,
      frameOrigins: read.frameOrigins,
    }).then((payload: OverlayPayload) => {
      if (payload?.action) overlay.apply(payload);
      settled = payload?.hold !== true;
    }).catch(() => undefined);
  };

  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(publish, 350);
  };

  browser.runtime.onMessage.addListener((message: { type?: string; payload?: OverlayPayload; delta?: number }) => {
    if (message.type === "apply" && message.payload) {
      overlay.apply(message.payload);
      settled = message.payload.hold !== true;
    }
    if (message.type === "rescan") {
      lastSignature = "";
      settled = false;
      publish(true);
    }
    if (message.type === "nudge" && typeof message.delta === "number") overlay.nudge(message.delta);
    if (message.type === "open-line-list") overlay.openLineList();
  });
  window.addEventListener("bilingual-hero-rescan", () => {
    lastSignature = "";
    settled = false;
    publish(true);
  });

  const title = document.querySelector("title");
  if (title) new MutationObserver(schedule).observe(title, { childList: true, subtree: true, characterData: true });
  watchPlayerRebuild(document, () => {
    lastSignature = "";
    settled = false;
    publish(true);
  });
  window.setInterval(() => publish(!settled), 1500);
  schedule();
}

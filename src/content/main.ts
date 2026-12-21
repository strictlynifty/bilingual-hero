import { netflixMetaFromSnapshot, type NetflixSnapshot } from "../detect/netflix-meta.ts";
import { browserApi } from "../platform/browser.ts";
import type { OverlayPayload } from "../shared/messages.ts";
import { Overlay } from "./overlay.ts";
import { overlayBox } from "./player-frame.ts";
import { watchPlayerRebuild } from "./player-watch.ts";
import { pageSignature, readPage, type PlayerHint } from "./read-page.ts";

function largeVideo(video: HTMLVideoElement | null): boolean {
  if (!video) return false;
  const rect = overlayBox(video);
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
  let playerHint: PlayerHint | null = null;

  const publish = (force = false) => {
    const read = readPage(document, playerHint);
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

  browser.runtime.onMessage.addListener((message: { type?: string; payload?: OverlayPayload; delta?: number }, _sender: unknown, sendResponse: (value: unknown) => void) => {
    if (message.type === "ping") {
      sendResponse({ ok: true });
      return true;
    }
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
  const pullPlayerMeta = () => {
    let host = "";
    try { host = location.hostname; } catch { /* a frame whose location cannot be read */ }
    if (!host.endsWith("netflix.com")) return;
    browser.runtime.sendMessage({ type: "netflix-meta" }).then((snap: NetflixSnapshot | null) => {
      const parsed = netflixMetaFromSnapshot(snap);
      if (!parsed) return;
      const same = playerHint
        && playerHint.title === parsed.title
        && playerHint.season === parsed.season
        && playerHint.episode === parsed.episode;
      playerHint = parsed;
      if (!same) {
        lastSignature = "";
        settled = false;
        publish(true);
      }
    }).catch(() => undefined);
  };

  window.setInterval(() => publish(!settled), 1500);
  window.setInterval(pullPlayerMeta, 4000);
  pullPlayerMeta();
  schedule();
}

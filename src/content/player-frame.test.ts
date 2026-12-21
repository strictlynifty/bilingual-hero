import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { collectVideos, overlayBox, overlayMountFrame, playerFrame, videoScore } from "./player-frame.ts";

function page(url: string, body: string): Document {
  return new JSDOM(`<!doctype html><html><body>${body}</body></html>`, { url }).window.document;
}

function box(el: Element, width: number, height: number, top = 0, left = 0): void {
  (el as HTMLElement).getBoundingClientRect = () => ({
    width, height, top, left, right: left + width, bottom: top + height, x: left, y: top, toJSON() { return {}; },
  }) as DOMRect;
}

test("collectVideos finds a player inside an open shadow root", () => {
  const doc = page("https://www.netflix.com/watch/1", `<div id="mount"></div>`);
  const mount = doc.getElementById("mount")!;
  const shadow = mount.attachShadow({ mode: "open" });
  shadow.innerHTML = `<video id="player"></video>`;
  const videos = collectVideos(doc);
  assert.equal(videos.length, 1);
  assert.equal(videos[0].id, "player");
});

test("Netflix overlay box uses the watch view when the video is a strip", () => {
  const doc = page("https://www.netflix.com/watch/1", `
    <div class="watch-video watch-video--player-view" id="frame" style="position:absolute">
      <video id="player"></video>
    </div>
  `);
  const video = doc.getElementById("player") as HTMLVideoElement;
  const frame = doc.getElementById("frame")!;
  box(video, 1280, 2);
  box(frame, 1280, 720);
  assert.equal(playerFrame(video), frame);
  assert.deepEqual(overlayBox(video), { top: 0, left: 0, width: 1280, height: 720 });
  assert.equal(overlayMountFrame(video), frame);
  assert.ok(videoScore(video) >= 1280 * 720);
});

test("a usable HTML5 video keeps its own rectangle", () => {
  const doc = page("https://example.com/watch", `<div id="wrap"><video id="player"></video></div>`);
  const video = doc.getElementById("player") as HTMLVideoElement;
  const wrap = doc.getElementById("wrap")!;
  box(video, 960, 540, 20, 10);
  box(wrap, 1200, 800, 0, 0);
  assert.deepEqual(overlayBox(video), { top: 20, left: 10, width: 960, height: 540 });
  assert.equal(overlayMountFrame(video), null);
});

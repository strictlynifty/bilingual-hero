import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { readPage } from "./read-page.ts";

const COOKIE = "First Party Site Performance and Functionality Cookies";

function page(url: string, body: string, title: string): Document {
  const html = `<!doctype html><html><head><title>${title}</title></head><body>${body}</body></html>`;
  return new JSDOM(html, { url }).window.document;
}

function box(el: Element, width: number, height: number, top = 0, left = 0): void {
  (el as HTMLElement).getBoundingClientRect = () => ({
    width,
    height,
    top,
    left,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON() { return {}; },
  }) as DOMRect;
}

test("Netflix ignores a visible and a hidden OneTrust cookie heading and uses the player title", () => {
  const doc = page("https://www.netflix.com/watch/80002479?trackId=1", `
    <div id="onetrust-consent-sdk">
      <h2 id="cookie-visible">${COOKIE}</h2>
    </div>
    <div id="onetrust-banner-sdk" style="display:none" aria-hidden="true">
      <h2 id="cookie-hidden">${COOKIE}</h2>
    </div>
    <div role="dialog" aria-modal="true">
      <h2 id="cookie-dialog">Manage Settings</h2>
    </div>
    <h1 id="cookie-zero">${COOKIE}</h1>
    <h2 id="long">Continue Watching Your Favorite Shows And Movies Today Please Enjoy</h2>
    <div class="watch-video watch-video--player-view">
      <video id="player"></video>
      <div data-uia="video-title"><h4>Peaky Blinders</h4></div>
    </div>
  `, "Netflix");
  box(doc.getElementById("cookie-visible")!, 640, 48, 140, 40);
  box(doc.getElementById("cookie-dialog")!, 640, 40, 180, 40);
  box(doc.getElementById("long")!, 700, 32, 120, 40);
  box(doc.getElementById("player")!, 1280, 720, 80, 0);
  box(doc.querySelector("[data-uia='video-title']")!, 420, 36, 100, 24);
  const found = readPage(doc);
  assert.equal(found.hasVideo, true);
  assert.equal(found.detection.title, "Peaky Blinders");
  assert.equal(found.detection.sources.page, "Peaky Blinders");
  assert.equal(found.detection.hostname, "netflix.com");
  assert.doesNotMatch(found.detection.title, /cookie|consent|functionality|settings/i);
  assert.equal(JSON.stringify(found.detection).includes(COOKIE), false);
});

test("a faded Netflix player title is used and the generic Netflix tab is not", () => {
  const doc = page("https://www.netflix.com/watch/70196252", `
    <h1 id="logo-text">Netflix</h1>
    <div class="watch-video watch-video--player-view" aria-hidden="true" style="opacity:0">
      <video id="player"></video>
      <div data-uia="video-title" id="show"><h4>Breaking Bad E1 Pilot</h4></div>
    </div>
  `, "Netflix");
  box(doc.getElementById("logo-text")!, 120, 28, 8, 8);
  box(doc.getElementById("player")!, 1280, 720, 40, 0);
  const found = readPage(doc);
  assert.equal(found.detection.title, "Breaking Bad");
  assert.notEqual(found.detection.title, "Netflix");
  assert.equal(found.detection.episode, 1);
  assert.equal(found.detection.episodeName, "Pilot");
});

test("Netflix video-title child nodes are spaced so the show name stays Breaking Bad", () => {
  const doc = page("https://www.netflix.com/watch/70196252", `
    <h1 id="logo-text">Netflix</h1>
    <div class="watch-video" aria-hidden="true" style="opacity:0">
      <video id="player"></video>
      <div data-uia="video-title" id="show"><h4>Breaking Bad</h4><span>E1</span><span>Pilot</span></div>
    </div>
  `, "Netflix");
  box(doc.getElementById("logo-text")!, 120, 28, 8, 8);
  box(doc.getElementById("player")!, 1280, 720, 40, 0);
  const found = readPage(doc);
  assert.equal(found.detection.title, "Breaking Bad");
  assert.notEqual(found.detection.title, "Netflix");
  assert.notEqual(found.detection.title, "Breaking BadE1Pilot");
  assert.equal(found.detection.episode, 1);
  assert.equal(found.detection.episodeName, "Pilot");
});

test("Netflix video-title accepts an S1:E1 child and a single text node", () => {
  const split = page("https://www.netflix.com/watch/70196252", `
    <div class="watch-video" style="opacity:0">
      <video id="player"></video>
      <div data-uia="video-title"><h4>Breaking Bad</h4><span>S1:E1</span><span>Pilot</span></div>
    </div>
  `, "Netflix");
  box(split.getElementById("player")!, 1280, 720, 0, 0);
  const fromParts = readPage(split).detection;
  assert.equal(fromParts.title, "Breaking Bad");
  assert.equal(fromParts.season, 1);
  assert.equal(fromParts.episode, 1);
  assert.notEqual(fromParts.title, "Breaking BadS1:E1Pilot");

  const single = page("https://www.netflix.com/watch/70196252", `
    <div class="watch-video">
      <video id="player"></video>
      <div data-uia="video-title"><h4>Breaking Bad E1 Pilot</h4></div>
    </div>
  `, "Netflix");
  box(single.getElementById("player")!, 1280, 720, 0, 0);
  box(single.querySelector("[data-uia='video-title']")!, 420, 36, 80, 24);
  const fromNode = readPage(single).detection;
  assert.equal(fromNode.title, "Breaking Bad");
  assert.equal(fromNode.episode, 1);
  assert.notEqual(fromNode.title, "Netflix");
});

test("a display:none Netflix player title is used without a pointer move", () => {
  const doc = page("https://www.netflix.com/watch/80117474", `
    <h1 id="logo">Netflix</h1>
    <h2 id="long">Continue Watching Your Favorite Shows And Movies Today Please Enjoy</h2>
    <div style="display:none">
      <div data-uia="video-title" id="show"><h4>One Piece</h4><span>E1</span></div>
    </div>
    <video id="player"></video>
  `, "Netflix");
  box(doc.getElementById("logo")!, 120, 28, 8, 8);
  box(doc.getElementById("long")!, 700, 32, 80, 20);
  box(doc.getElementById("player")!, 1280, 720, 40, 0);
  const found = readPage(doc);
  assert.equal(found.detection.title, "One Piece");
  assert.equal(found.detection.episode, 1);
  assert.notEqual(found.detection.title, "Netflix");
  assert.doesNotMatch(found.detection.title, /continue watching/i);
});

test("a player hint fills the title and season while the control bar is absent", () => {
  const doc = page("https://www.netflix.com/watch/80117474", `
    <h1 id="logo">Netflix</h1>
    <video id="player"></video>
  `, "Netflix");
  box(doc.getElementById("logo")!, 120, 28, 8, 8);
  box(doc.getElementById("player")!, 1280, 720, 40, 0);
  const found = readPage(doc, { title: "One Piece", season: 1, episode: 1 });
  assert.equal(found.detection.title, "One Piece");
  assert.equal(found.detection.season, 1);
  assert.equal(found.detection.episode, 1);
  assert.equal(found.detection.ask, false);
});

test("a separate faded Netflix episode line still names the show", () => {
  const doc = page("https://www.netflix.com/watch/70196252", `
    <div class="watch-video" style="opacity:0" aria-hidden="true">
      <video id="player"></video>
      <h4 data-uia="video-title" id="show">Breaking Bad</h4>
      <span data-uia="episode-title" id="episode">E1 Pilot</span>
    </div>
  `, "Netflix");
  box(doc.getElementById("player")!, 1280, 720, 0, 0);
  const found = readPage(doc);
  assert.equal(found.detection.title, "Breaking Bad");
  assert.equal(found.detection.episode, 1);
  assert.notEqual(found.detection.title, "Netflix");
});

test("hidden, zero-size, and aria-hidden headings are not the title", () => {
  const doc = page("https://www.netflix.com/watch/80002479", `
    <h1 id="ghost" style="opacity:0">Wrong Show</h1>
    <div style="display:none"><h1 id="nested">Nested Show</h1></div>
    <h1 id="aria" aria-hidden="true">Secret Show</h1>
    <h1 id="flat">Flat Show</h1>
    <h1 id="real">Peaky Blinders</h1>
  `, "Netflix");
  box(doc.getElementById("ghost")!, 400, 40, 0, 0);
  box(doc.getElementById("nested")!, 400, 40, 0, 0);
  box(doc.getElementById("aria")!, 400, 40, 0, 0);
  box(doc.getElementById("real")!, 400, 40, 0, 0);
  const found = readPage(doc);
  assert.equal(found.detection.title, "Peaky Blinders");
});

test("Disney+ ignores a consent dialog heading and uses the player title", () => {
  const doc = page("https://www.disneyplus.com/play/series", `
    <div role="dialog" aria-modal="true" id="consent-modal">
      <h1 id="privacy">Privacy Preferences</h1>
      <h2 id="manage">Manage Settings</h2>
    </div>
    <div class="consent-banner" id="cookie-banner"><h2 id="necessary">Strictly Necessary Cookies</h2></div>
    <video id="player"></video>
    <div class="title-field" id="title">Andor</div>
  `, "Disney+");
  box(doc.getElementById("privacy")!, 480, 40, 20, 20);
  box(doc.getElementById("manage")!, 480, 32, 70, 20);
  box(doc.getElementById("necessary")!, 480, 32, 120, 20);
  box(doc.getElementById("player")!, 1280, 720, 0, 0);
  box(doc.getElementById("title")!, 300, 36, 40, 40);
  const found = readPage(doc);
  assert.equal(found.detection.title, "Andor");
  assert.doesNotMatch(found.detection.title, /privacy|cookie|consent|settings/i);
});

test("a Netflix video inside an open shadow root is found", () => {
  const doc = page("https://www.netflix.com/watch/70196252", `<div id="mount"></div>`, "Netflix");
  const mount = doc.getElementById("mount")!;
  const shadow = mount.attachShadow({ mode: "open" });
  shadow.innerHTML = `<div class="watch-video watch-video--player-view"><video id="player"></video><div data-uia="video-title"><h4>Breaking Bad</h4></div></div>`;
  const video = shadow.getElementById("player")!;
  box(video, 1280, 720, 0, 0);
  const found = readPage(doc);
  assert.equal(found.hasVideo, true);
  assert.equal(found.video, video);
});

test("a collapsed Netflix video still counts through the watch view", () => {
  const doc = page("https://www.netflix.com/watch/70196252", `
    <div class="watch-video watch-video--player-view" id="player-frame">
      <video id="player"></video>
      <div data-uia="video-title"><h4>Breaking Bad</h4><span>S1:E2</span></div>
    </div>
  `, "Netflix");
  box(doc.getElementById("player")!, 1280, 2, 0, 0);
  box(doc.getElementById("player-frame")!, 1280, 720, 0, 0);
  Object.defineProperty(doc.getElementById("player")!, "videoWidth", { configurable: true, get: () => 1920 });
  Object.defineProperty(doc.getElementById("player")!, "videoHeight", { configurable: true, get: () => 1080 });
  const found = readPage(doc);
  assert.equal(found.hasVideo, true);
  assert.equal(found.detection.title, "Breaking Bad");
  assert.equal(found.detection.season, 1);
  assert.equal(found.detection.episode, 2);
});

test("Hulu ignores a cookie banner heading and uses the player title", () => {
  const doc = page("https://www.hulu.com/watch/abc", `
    <div id="cookie-banner" class="consent-banner">
      <h2 id="cookies">Strictly Necessary Cookies</h2>
      <h3 id="targeting">Targeting</h3>
    </div>
    <div class="PlayerMetadata">
      <span class="PlayerMetadata__titleText" id="title">The Bear</span>
    </div>
    <video id="player"></video>
  `, "Hulu");
  box(doc.getElementById("cookies")!, 500, 36, 10, 10);
  box(doc.getElementById("targeting")!, 200, 28, 50, 10);
  box(doc.getElementById("title")!, 240, 32, 80, 40);
  box(doc.getElementById("player")!, 1280, 720, 0, 0);
  const found = readPage(doc);
  assert.equal(found.detection.title, "The Bear");
  assert.doesNotMatch(found.detection.title, /cookie|consent|targeting|strictly/i);
});

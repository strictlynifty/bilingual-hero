import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { Overlay } from "./overlay.ts";
import type { Cue } from "../shared/types.ts";

const cue: Cue = { start: 0, end: 4, text: "By order of the Peaky Blinders.", position: "bottom", sign: false, italic: false };

interface Page {
  window: Window & typeof globalThis;
  setFullscreen: (el: Element | null) => void;
  added: Array<{ cues: unknown[] }>;
}

function withPage(run: (page: Page) => void): void {
  const dom = new JSDOM("<!doctype html><html><head><title>Netflix</title></head><body></body></html>", {
    url: "https://www.netflix.com/watch/80002479",
  });
  const window = dom.window;
  const root = globalThis as unknown as Record<string, unknown>;
  const previous = {
    window: root.window,
    document: root.document,
    HTMLElement: root.HTMLElement,
    Event: root.Event,
    MouseEvent: root.MouseEvent,
    KeyboardEvent: root.KeyboardEvent,
    getComputedStyle: root.getComputedStyle,
    VTTCue: root.VTTCue,
    browser: root.browser,
  };
  root.window = window;
  root.document = window.document;
  root.HTMLElement = window.HTMLElement;
  root.Event = window.Event;
  root.MouseEvent = window.MouseEvent;
  root.KeyboardEvent = window.KeyboardEvent;
  root.getComputedStyle = window.getComputedStyle.bind(window);
  root.VTTCue = class VTTCue {
    startTime: number;
    endTime: number;
    text: string;
    constructor(startTime: number, endTime: number, text: string) {
      this.startTime = startTime;
      this.endTime = endTime;
      this.text = text;
    }
  };
  root.browser = { runtime: { getURL: (path: string) => `chrome-extension://test/${path}` } };
  let fullscreen: Element | null = null;
  Object.defineProperty(window.document, "fullscreenElement", {
    configurable: true,
    get: () => fullscreen,
  });
  const added: Array<{ cues: unknown[] }> = [];
  window.HTMLVideoElement.prototype.addTextTrack = function addTextTrack() {
    const track = {
      mode: "disabled" as const,
      cues: [] as unknown[],
      addCue(item: unknown) { this.cues.push(item); },
      removeCue(item: unknown) {
        const index = this.cues.indexOf(item);
        if (index >= 0) this.cues.splice(index, 1);
      },
    };
    added.push(track);
    return track as unknown as TextTrack;
  };
  try {
    run({
      window,
      setFullscreen: (el) => { fullscreen = el; },
      added,
    });
  } finally {
    Object.assign(root, previous);
    window.close();
  }
}

test("windowed playback stacks the overlay above a swapped video", () => {
  withPage(({ window }) => {
    const overlay = new Overlay();
    const video = window.document.createElement("video");
    const replacement = window.document.createElement("video");
    window.document.body.append(video, replacement);
    overlay.setVideo(video);
    overlay.apply({ action: "render", cues: [cue] });
    const host = window.document.getElementById("bilingual-hero-overlay");
    assert.ok(host);
    assert.equal(host.parentElement, window.document.documentElement);
    assert.equal(host.style.getPropertyValue("position"), "fixed");
    assert.equal(host.style.getPropertyValue("z-index"), "2147483647");
    assert.equal(host.style.getPropertyPriority("z-index"), "important");
    const decoy = window.document.createElement("div");
    window.document.documentElement.append(decoy);
    assert.equal(window.document.documentElement.lastElementChild, decoy);
    overlay.setVideo(replacement);
    assert.equal(host.parentElement, window.document.documentElement);
    assert.equal(window.document.documentElement.lastElementChild, host);
  });
});

test("fullscreenchange reparents into a container and restores on exit", () => {
  withPage(({ window, setFullscreen, added }) => {
    const overlay = new Overlay();
    const player = window.document.createElement("div");
    const video = window.document.createElement("video");
    player.append(video);
    window.document.body.append(player);
    overlay.setVideo(video);
    overlay.apply({ action: "render", cues: [cue] });
    const host = window.document.getElementById("bilingual-hero-overlay");
    assert.ok(host);

    setFullscreen(player);
    window.document.dispatchEvent(new window.Event("fullscreenchange"));
    assert.equal(host.parentElement, player);
    assert.equal(added.length, 0);

    setFullscreen(null);
    window.document.dispatchEvent(new window.Event("fullscreenchange"));
    assert.equal(host.parentElement, window.document.documentElement);

    setFullscreen(video);
    window.document.dispatchEvent(new window.Event("fullscreenchange"));
    assert.equal(host.parentElement, window.document.documentElement);
    assert.equal(video.contains(host), false);
    assert.equal(added.length, 1);
    assert.ok(added[0].cues.length > 0);
  });
});

test("a player rebuild that drops the overlay attaches the same host again", () => {
  withPage(({ window }) => {
    const overlay = new Overlay();
    const video = window.document.createElement("video");
    window.document.body.append(video);
    overlay.setVideo(video);
    const host = window.document.getElementById("bilingual-hero-overlay");
    assert.ok(host);
    host.remove();
    assert.equal(host.isConnected, false);
    overlay.setVideo(video);
    assert.equal(host.isConnected, true);
    assert.equal(host.parentElement, window.document.documentElement);
    assert.equal(window.document.querySelectorAll("#bilingual-hero-overlay").length, 1);
  });
});

test("fullscreen fills the player when the video box collapses to a strip", () => {
  withPage(({ window, setFullscreen }) => {
    const overlay = new Overlay();
    const player = window.document.createElement("div");
    const video = window.document.createElement("video");
    player.append(video);
    window.document.body.append(player);
    const box = (el: Element, width: number, height: number, top: number, left: number) => {
      (el as HTMLElement).getBoundingClientRect = () => ({
        width, height, top, left, right: left + width, bottom: top + height, x: left, y: top, toJSON() { return {}; },
      }) as DOMRect;
    };
    box(video, 1920, 2, 0, 0);
    box(player, 1920, 1080, 0, 0);
    overlay.setVideo(video);
    overlay.apply({ action: "render", cues: [cue], style: { fontFamily: "sans-serif", fontSize: 5.4, color: "#fff", outlineWidth: 2, outlineColor: "#000", shadow: false, backgroundOn: false, backgroundColor: "#000", backgroundOpacity: 0, verticalPosition: 14 } });
    setFullscreen(player);
    window.document.dispatchEvent(new window.Event("fullscreenchange"));
    const host = window.document.getElementById("bilingual-hero-overlay");
    assert.ok(host);
    assert.equal(host.parentElement, player);
    assert.equal(host.style.getPropertyValue("position"), "absolute");
    assert.equal(host.style.width, "100%");
    assert.equal(host.style.height, "100%");
    assert.equal(host.style.top, "0px");
    const lines = host.shadowRoot?.querySelector(".lines") as HTMLElement | null;
    assert.equal(lines?.parentElement?.style.getPropertyValue("--bottom"), "14%");
  });
});

test("the on-video button moves aside a top-right player control", () => {
  withPage(({ window }) => {
    const overlay = new Overlay();
    const player = window.document.createElement("div");
    const video = window.document.createElement("video");
    const control = window.document.createElement("button");
    player.append(video, control);
    window.document.body.append(player);
    const box = (el: Element, width: number, height: number, top: number, left: number) => {
      (el as HTMLElement).getBoundingClientRect = () => ({
        width, height, top, left, right: left + width, bottom: top + height, x: left, y: top, toJSON() { return {}; },
      }) as DOMRect;
    };
    box(video, 1280, 720, 0, 0);
    box(control, 40, 40, 16, 1220);
    overlay.setVideo(video);
    overlay.apply({ action: "render", cues: [cue] });
    const host = window.document.getElementById("bilingual-hero-overlay");
    const mark = host?.shadowRoot?.querySelector(".mark");
    assert.ok(mark);
    assert.equal(mark.classList.contains("clear"), true);
  });
});

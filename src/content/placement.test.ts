import assert from "node:assert/strict";
import { test } from "node:test";
import { effectiveLift, liftAfterDrag, nudgeAfterReflow, placeOverlay } from "./placement.ts";

const video = { top: 80, left: 40, width: 1280, height: 720 };

test("windowed playback uses the video rectangle in the viewport", () => {
  const placed = placeOverlay({ video, parentIsFullscreen: false });
  assert.equal(placed.mode, "fixed-viewport");
  if (placed.mode !== "fixed-viewport") return;
  assert.equal(placed.top, 80);
  assert.equal(placed.left, 40);
  assert.equal(placed.width, 1280);
  assert.equal(placed.height, 720);
});

test("a fullscreen video that fills the player fills the overlay too", () => {
  const parent = { top: 0, left: 0, width: 1920, height: 1080 };
  const placed = placeOverlay({
    video: { top: 0, left: 0, width: 1920, height: 1080 },
    parentIsFullscreen: true,
    parent,
  });
  assert.equal(placed.mode, "absolute-fill");
});

test("a collapsed fullscreen video does not keep a short box at the top", () => {
  const parent = { top: 0, left: 0, width: 1920, height: 1080 };
  const placed = placeOverlay({
    video: { top: 0, left: 0, width: 1920, height: 2 },
    parentIsFullscreen: true,
    parent,
  });
  assert.equal(placed.mode, "absolute-fill");
});

test("a video inset in a fullscreen container uses percentages of that container", () => {
  const parent = { top: 0, left: 0, width: 1920, height: 1080 };
  const placed = placeOverlay({
    video: { top: 100, left: 200, width: 800, height: 450 },
    parentIsFullscreen: true,
    parent,
  });
  assert.equal(placed.mode, "absolute-percent");
  if (placed.mode !== "absolute-percent") return;
  assert.ok(Math.abs(placed.top - (100 / 1080) * 100) < 0.01);
  assert.ok(Math.abs(placed.left - (200 / 1920) * 100) < 0.01);
  assert.ok(Math.abs(placed.height - (450 / 1080) * 100) < 0.01);
});

test("dragging down lowers the line, and a collapsed frame ignores the drag", () => {
  assert.ok(liftAfterDrag(14, 100, 1000) < 14);
  assert.equal(liftAfterDrag(14, 500, 20), 14);
  assert.equal(liftAfterDrag(14, -100, 1000) > 14, true);
});

test("a nudge from a collapsed frame is dropped once the player has a real height", () => {
  assert.equal(nudgeAfterReflow(2, 1080, -30), 0);
  assert.equal(nudgeAfterReflow(720, 1080, 6), 6);
  assert.equal(effectiveLift(14, 0), 14);
  assert.equal(effectiveLift(14, 4), 18);
});

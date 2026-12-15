import assert from "node:assert/strict";
import { test } from "node:test";
import { formatOffset, parseOffset, snapToNotch } from "./offset.ts";
import { activeCues, subtitleClock, syncFromFirstTap, syncFromOffset, syncFromSecondTap } from "./sync.ts";
import type { Cue } from "../shared/types.ts";

test("typed offsets: comma, unicode minus, plus, and plain decimals", () => {
  assert.equal(parseOffset("-1,25"), -1.25);
  assert.equal(parseOffset("−1.25"), -1.25);
  assert.equal(parseOffset("+0.5"), 0.5);
  assert.equal(parseOffset("-1.25"), -1.25);
  assert.equal(parseOffset("0"), 0);
  assert.equal(parseOffset("  +1,5 s "), 1.5);
  assert.equal(parseOffset("nope"), null);
  assert.equal(parseOffset(""), null);
  assert.equal(parseOffset("-1,25"), -1.25);
  assert.notEqual(parseOffset("-1,25"), snapToNotch(-1.25));
});

test("slider snaps to 0.5 s notches, including negatives", () => {
  assert.equal(snapToNotch(0.2), 0);
  assert.equal(snapToNotch(0.25), 0.5);
  assert.equal(snapToNotch(1.25), 1.5);
  assert.equal(snapToNotch(-1.25), -1.5);
  assert.equal(snapToNotch(-0.2), 0);
  assert.equal(snapToNotch(0.5), 0.5);
  assert.equal(snapToNotch(-10), -10);
  for (let step = -20; step <= 20; step++) {
    const value = snapToNotch(step * 0.5);
    assert.equal(value * 2, Math.round(value * 2));
  }
});

test("negative offset shows the line earlier", () => {
  const cue: Cue = { start: 12, end: 14, text: "Now", position: "bottom", sign: false, italic: false };
  const sync = syncFromOffset(parseOffset("-1,25") ?? 0);
  assert.equal(sync.offset, -1.25);
  assert.equal(subtitleClock(10.75, sync), 12);
  assert.equal(activeCues([cue], 10.75, sync, true).length, 1);
  assert.equal(activeCues([cue], 13, sync, true).length, 0);
});

test("one tap sets the offset and a later tap corrects drift", () => {
  const first = syncFromFirstTap(10, 12);
  assert.equal(first.offset, -2);
  assert.equal(subtitleClock(10, first), 12);
  const second = syncFromSecondTap(first, 100, 98);
  assert.equal(subtitleClock(10, second), 12);
  assert.equal(subtitleClock(100, second), 98);
  const mid = subtitleClock(55, second);
  assert.ok(mid > 12 && mid < 98);
  assert.notEqual(subtitleClock(55, second), 55 - first.offset);
});

test("format uses a unicode minus for negative offsets", () => {
  assert.equal(formatOffset(-1.25), "−1.25 s");
  assert.equal(formatOffset(0.5), "+0.50 s");
});

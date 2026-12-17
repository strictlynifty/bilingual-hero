import assert from "node:assert/strict";
import { test } from "node:test";
import type { Cue } from "../shared/types.ts";
import type { ParsedFile } from "./parse-file.ts";
import { pickParsed } from "./pick-file.ts";

function named(name: string, lines = 1): ParsedFile {
  const cues: Cue[] = Array.from({ length: lines }, () => ({
    start: 0,
    end: 1,
    text: "line",
    position: "bottom",
    sign: false,
    italic: false,
  }));
  return { name, format: "srt", encoding: "utf-8", cues, bytes: new Uint8Array() };
}

test("a season pack for S1E1 uses S01E01 and not the 01 inside S01E06", () => {
  const files = [
    named("Breaking.Bad.S01E06.srt", 40),
    named("Breaking.Bad.S01E05.srt", 30),
    named("Breaking.Bad.S01E01.srt", 4),
  ];
  assert.equal(pickParsed(files, 1, 1).name, "Breaking.Bad.S01E01.srt");
  assert.equal(pickParsed([named("Show.S01E06.srt"), named("Show.S01E01.Pilot.srt")], 1, 1).name, "Show.S01E01.Pilot.srt");
  assert.equal(pickParsed([named("Show.S1E6.srt"), named("Show.S1E1.srt")], 1, 1).name, "Show.S1E1.srt");
  assert.equal(pickParsed([named("Show.1x06.srt"), named("Show.1x01.srt")], 1, 1).name, "Show.1x01.srt");
});

test("explicit episode names beat a bare number, and S01 alone is not episode 1", () => {
  const files = [
    named("Breaking Bad - Season 1.srt", 20),
    named("notes 01.srt", 8),
    named("Breaking Bad - E01.srt", 2),
  ];
  assert.equal(pickParsed(files, 1, 1).name, "Breaking Bad - E01.srt");
  assert.equal(pickParsed([named("Ep01.srt"), named("Episode 6.srt")], 1, 1).name, "Ep01.srt");
  assert.equal(pickParsed([named("Episode 1.srt"), named("Episode 06.srt")], 1).name, "Episode 1.srt");
  const wrongOnly = [named("Breaking.Bad.S01E06.srt", 50), named("Breaking.Bad.S01E05.srt", 10)];
  assert.equal(pickParsed(wrongOnly, 1, 1).name, "Breaking.Bad.S01E06.srt");
  assert.notEqual(pickParsed([named("Show.S02E01.srt", 20), named("Show.S01E01.srt", 2)], 1, 1).name, "Show.S02E01.srt");
});

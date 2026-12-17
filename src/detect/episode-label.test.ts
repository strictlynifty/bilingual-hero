import assert from "node:assert/strict";
import { test } from "node:test";
import { formatSeasonEpisode, formatTitleWithNumbers } from "./episode-label.ts";

test("a missing season is not rendered as a double space", () => {
  assert.equal(formatSeasonEpisode(undefined, 1), "Episode 1");
  assert.equal(formatSeasonEpisode(null, 1), "Episode 1");
  assert.doesNotMatch(formatSeasonEpisode(undefined, 1), /Season/);
  assert.doesNotMatch(formatSeasonEpisode(undefined, 1), / {2}/);
  assert.equal(formatSeasonEpisode(1, 1), "Season 1, Episode 1");
  assert.equal(formatSeasonEpisode(2, undefined), "Season 2");
  assert.equal(formatSeasonEpisode(undefined, undefined), "");
});

test("a title keeps the episode when the season is blank", () => {
  assert.equal(formatTitleWithNumbers("One Piece", undefined, 1), "One Piece, Episode 1");
  assert.equal(formatTitleWithNumbers("One Piece", 1, 1), "One Piece S1E1");
  assert.equal(formatTitleWithNumbers("One Piece", undefined, undefined), "One Piece");
  assert.doesNotMatch(formatTitleWithNumbers("One Piece", undefined, 1), /Season\s+Episode/);
});

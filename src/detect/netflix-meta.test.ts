import assert from "node:assert/strict";
import { test } from "node:test";
import { detectTitle } from "./detect.ts";
import { netflixMetaFromSnapshot } from "./netflix-meta.ts";

test("player metadata prefers the series name and keeps season and episode", () => {
  const meta = netflixMetaFromSnapshot({
    seriesTitle: "One Piece",
    title: "I'm Luffy! The Man Who's Gonna Be King of the Pirates!",
    season: 1,
    episode: 1,
  });
  assert.deepEqual(meta, { title: "One Piece", season: 1, episode: 1 });
});

test("player metadata rejects a cookie heading and a bare Netflix tab", () => {
  assert.equal(netflixMetaFromSnapshot({ title: "Strictly Necessary Cookies" }), null);
  assert.equal(netflixMetaFromSnapshot({ title: "Netflix" }), null);
  assert.equal(netflixMetaFromSnapshot(null), null);
});

test("a trusted player title is enough when the tab is only Netflix", () => {
  const found = detectTitle({
    url: "https://www.netflix.com/watch/80117474",
    tabTitle: "Netflix",
    pageTexts: [],
    playerTitle: "One Piece",
    playerTrusted: true,
    hintedTitle: "One Piece",
    hintedSeason: 1,
    hintedEpisode: 1,
  });
  assert.equal(found.title, "One Piece");
  assert.equal(found.season, 1);
  assert.equal(found.episode, 1);
  assert.equal(found.ask, false);
  assert.equal(found.confidence, "high");
  assert.doesNotMatch(found.title, /cookie|consent/i);
});

test("a trusted player title with no season searches by episode and does not ask", () => {
  const found = detectTitle({
    url: "https://www.netflix.com/watch/80117474",
    tabTitle: "Netflix",
    pageTexts: [],
    playerTitle: "One Piece",
    playerTrusted: true,
    hintedTitle: "One Piece",
    hintedEpisode: 1,
  });
  assert.equal(found.title, "One Piece");
  assert.equal(found.season, undefined);
  assert.equal(found.episode, 1);
  assert.equal(found.ask, false);
  assert.match(found.reasons.join(" "), /episode number only/i);
});

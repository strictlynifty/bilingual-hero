import assert from "node:assert/strict";
import { test } from "node:test";
import { detectTitle } from "./detect.ts";
import { parseWatchUrl } from "./normalize.ts";

test("movie page: tab, player text, and address slug agree", () => {
  const found = detectTitle({
    url: "https://www.1waves.gd/movies/18843-dr-dolittle-3?streaming=true",
    tabTitle: "Watch Dr. Dolittle 3 (2006) Online Free in HD - 1Waves",
    pageTexts: ["Dr. Dolittle 3", "1h 33m"],
  });
  assert.equal(found.title, "Dr. Dolittle 3");
  assert.equal(found.year, 2006);
  assert.equal(found.kind, "movie");
  assert.equal(found.ask, false);
  assert.equal(found.confidence, "high");
  assert.equal(found.addressNumber, 18843);
});

test("MeowTV: site-name tab is ignored, so a lone player title asks", () => {
  const found = detectTitle({
    url: "https://meowtv.ru/play/movie/21765",
    tabTitle: "MeowTV — Stream movies, TV shows & anime",
    pageTexts: ["Good Boy!"],
  });
  assert.equal(found.title, "Good Boy!");
  assert.equal(found.ask, true);
  assert.equal(found.sources.tab, undefined);
});

test("primeflix Player tab is missing; page title is kept and asked", () => {
  const found = detectTitle({
    url: "https://primeflix.to/watch/12345",
    tabTitle: "Player",
    pageTexts: ["You're Watching Bad Day (2026)"],
  });
  assert.equal(found.title, "Bad Day");
  assert.equal(found.year, 2026);
  assert.equal(found.ask, true);
});

test("Movy series: tab show name, player S1 E1, address season and episode", () => {
  const found = detectTitle({
    url: "https://www.movy.sx/tv/97860/1/1?play=true",
    tabTitle: "Harbor Lights | Movy",
    pageTexts: ["Harbor Lights", "S1 E1 BALL"],
  });
  assert.equal(found.title, "Harbor Lights");
  assert.equal(found.season, 1);
  assert.equal(found.episode, 1);
  assert.equal(found.episodeName, "BALL");
  assert.equal(found.kind, "episode");
  assert.equal(found.ask, false);
  assert.equal(found.addressNumber, 97860);
});

test("flixgaze heading carries season, episode, and name", () => {
  const found = detectTitle({
    url: "https://flixgaze.com/shows/the-last-of-us/season-2-episode-7-convergence",
    tabTitle: "The Last of Us: Season 2, Episode 7 – Convergence – FlixGaze",
    pageTexts: ["The Last of Us: Season 2, Episode 7 – Convergence"],
  });
  assert.equal(found.title, "The Last of Us");
  assert.equal(found.season, 2);
  assert.equal(found.episode, 7);
  assert.equal(found.episodeName, "Convergence");
  assert.equal(found.ask, false);
});

test("popcornmovies keeps the episode under the player when the tab omits it", () => {
  const found = detectTitle({
    url: "https://popcornmovies.st/tv/123",
    tabTitle: "Watch Signal · PopcornMovies",
    pageTexts: ["Signal / S1 · E1 · You're Doomed"],
  });
  assert.equal(found.title, "Signal");
  assert.equal(found.season, 1);
  assert.equal(found.episode, 1);
  assert.equal(found.ask, false);
});

test("disagreeing tab and page ask instead of guessing", () => {
  const found = detectTitle({
    url: "https://example.com/watch/10",
    tabTitle: "Inception (2010) Full Movie - Example",
    pageTexts: ["Good Boy"],
  });
  assert.equal(found.ask, true);
  assert.equal(found.confidence, "low");
});

test("Crunchyroll uses the series link and the E2 label, and asks when season is missing", () => {
  const found = detectTitle({
    url: "https://www.crunchyroll.com/es/watch/G8WUNX744/north-wind",
    tabTitle: "Harbor Lights North Wind - Ver en Crunchyroll en español",
    pageTexts: ["E2 - North Wind"],
    seriesLinkText: "Harbor Lights",
    episodeLabel: "E2 - North Wind",
  });
  assert.equal(found.site, "crunchyroll");
  assert.equal(found.title, "Harbor Lights");
  assert.equal(found.episode, 2);
  assert.equal(found.season, undefined);
  assert.equal(found.ask, true);
  assert.equal(found.addressNumber, undefined);
});

test("Crunchyroll with Season in the tab does not ask", () => {
  const found = detectTitle({
    url: "https://www.crunchyroll.com/es/watch/GE00389313ES419/the-god-who-destroys",
    tabTitle: "Season 1 Dragon Ball Super - Watch on Crunchyroll",
    pageTexts: ["E1 - El Dios"],
    seriesLinkText: "Dragon Ball Super",
    episodeLabel: "E1 - El Dios",
  });
  assert.equal(found.title, "Dragon Ball Super");
  assert.equal(found.season, 1);
  assert.equal(found.episode, 1);
  assert.equal(found.ask, false);
});

test("a tab title alone never loads as a sure match", () => {
  const found = detectTitle({
    url: "https://example.com/player",
    tabTitle: "Dune: Part Three",
    pageTexts: [],
  });
  assert.equal(found.title, "Dune: Part Three");
  assert.equal(found.ask, true);
});

test("address parser reads slug ids and tv paths", () => {
  const movie = parseWatchUrl("https://rivo.st/movie/play/969681-spider-man-brand-new-day");
  assert.equal(movie.numericId, 969681);
  assert.match(movie.slugTitle ?? "", /spider man/i);
  const flow = parseWatchUrl("https://www.1flow.st/play?id=1170608&type=movie");
  assert.equal(flow.numericId, 1170608);
  assert.equal(flow.kindHint, "movie");
});

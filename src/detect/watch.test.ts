import assert from "node:assert/strict";
import { test } from "node:test";
import { isWatchPage, readyToLoad } from "./watch.ts";
import { cleanBrowserTitle, mergeFrameWithTop, repairFromTab, topPageStillCurrent } from "./title-repair.ts";
import { downloadNeedsConfirm, onePerHost, resultMatchesRequest, resultMatchesTitle } from "../hosts/match.ts";
import { savedEpisodeMatch, savedFileMatch, savedTitlesMatch } from "../background/library.ts";
import { mergeFrameOrigins } from "../shared/origins.ts";
import type { Detection, HostResult } from "../shared/types.ts";

const playing = { large: true, playingLong: true };
const idle = { large: true, playingLong: false };

test("Crunchyroll watch pages count only while a long video plays", () => {
  const watch = "https://www.crunchyroll.com/watch/G8WUNX744/tower-of-god";
  const series = "https://www.crunchyroll.com/series/GR75Q020Y/tower-of-god";
  assert.equal(isWatchPage(watch, playing), true);
  assert.equal(isWatchPage(watch, idle), false);
  assert.equal(isWatchPage(series, playing), false);
  assert.equal(isWatchPage("https://static.crunchyroll.com/vilos-v2/web/vilos/player.html", playing), false);
});

test("movie sites follow playback, not a fixed address list", () => {
  assert.equal(isWatchPage("https://flixgaze.com/the-last-of-us/season-2-episode-7-convergence.html", playing), true);
  assert.equal(isWatchPage("https://hollymoviehd.cc/inception-2010/", playing), true);
  assert.equal(isWatchPage("https://onlyflix.to/episodes/the-gentlemen-s02e01-episode-2-1/", playing), true);
  assert.equal(isWatchPage("https://www.movy.sx/tv/456", playing), true);
  assert.equal(isWatchPage("https://lemovie.site/movie/1515392", idle), false);
  assert.equal(isWatchPage("https://example.com/", playing), false);
  assert.equal(isWatchPage("https://example.com/browse", playing), false);
});

test("automatic load waits until the title has settled", () => {
  const base = { ask: false, confidence: "high", identity: "tower|episode|1|13|en", stableIdentity: "tower|episode|1|13|en", stableSince: 0, now: 3000, playingLong: true, force: false };
  assert.equal(readyToLoad(base), true);
  assert.equal(readyToLoad({ ...base, now: 1000 }), false);
  assert.equal(readyToLoad({ ...base, playingLong: false }), false);
  assert.equal(readyToLoad({ ...base, ask: true }), false);
  assert.equal(readyToLoad({ ...base, now: 100, force: true }), true);
});

test("a frame title is replaced from the tab address", () => {
  const frame = {
    site: "movie",
    hostname: "megacloud.tv",
    pageUrl: "https://megacloud.tv/embed-2/e-1",
    kind: "unknown",
    title: "megacloud.tv",
    confidence: "low",
    ask: true,
    reasons: [],
    sources: {},
  } as Detection;
  const repaired = repairFromTab(frame, "https://www.movy.sx/tv/97860/1/13", "Harbor Lights | Movy");
  assert.equal(repaired.title.includes("Harbor Lights"), true);
  assert.equal(repaired.season, 1);
  assert.equal(repaired.episode, 13);
  assert.equal(repaired.hostname, "movy.sx");
});

function row(partial: Partial<HostResult>): HostResult {
  return {
    key: partial.key || "k",
    source: partial.source || "opensubtitles",
    language: "en",
    release: partial.release || "",
    releaseGroup: "",
    fileName: partial.fileName || "a.srt",
    hearingImpaired: false,
    machineTranslated: false,
    aiTranslated: false,
    downloads: 1,
    pageUrl: "https://example.com",
    featureTitle: partial.featureTitle,
    episode: partial.episode,
    season: partial.season,
    scopedById: partial.scopedById,
  };
}

test("other shows are not treated as the same series", () => {
  assert.equal(resultMatchesTitle(row({ featureTitle: "Harbor Lights", release: "[SampleGroup] Harbor Lights - 13" }), "Harbor Lights"), true);
  assert.equal(resultMatchesTitle(row({ featureTitle: "Lights Eater", release: "Lights Eater - 13" }), "Harbor Lights"), false);
  assert.equal(resultMatchesRequest(row({ release: "[OtherGroup] North Pier - 13", episode: 13, season: 1 }), { title: "Harbor Lights", season: 1, episode: 13 }, { trustHost: true }), true);
  assert.equal(resultMatchesRequest(row({ release: "[OtherGroup] North Pier - 13", episode: 13, season: 1 }), { title: "Harbor Lights", season: 1, episode: 13 }), false);
  assert.equal(resultMatchesRequest(row({ release: "[OtherGroup] North Pier - 13", featureTitle: "Harbor Lights", episode: 13, season: 1 }), { title: "Harbor Lights", season: 1, episode: 13 }), true);
  assert.equal(resultMatchesRequest(row({ release: "[OtherGroup] North Pier - 13", episode: 13, season: 1, scopedById: true }), { title: "Harbor Lights", season: 1, episode: 13 }), true);
});

test("a saved movie does not load for a different movie", () => {
  assert.equal(savedTitlesMatch("Dune", "Dune: Part Two"), false);
  assert.equal(savedTitlesMatch("Alien", "Alien: Romulus"), false);
  assert.equal(savedTitlesMatch("Dune", "Dune"), true);
  const dune = { language: "en", title: "Dune", kind: "movie" as const, season: undefined, episode: undefined };
  assert.equal(savedEpisodeMatch(dune, { title: "Dune: Part Two", kind: "movie" }, "en"), false);
  assert.equal(savedEpisodeMatch(dune, { title: "Dune", kind: "movie" }, "en"), true);
  assert.equal(savedEpisodeMatch({ ...dune, year: 1984 }, { title: "Dune", kind: "movie", year: 2021 }, "en"), false);
  assert.equal(savedEpisodeMatch({ ...dune, year: 2021 }, { title: "Dune", kind: "movie", year: 2021 }, "en"), true);
  assert.equal(savedFileMatch(
    { language: "en", source: "opensubtitles", fileName: "other.srt", release: "Other", hostKey: "os:2" },
    { key: "os:9", source: "opensubtitles", fileName: "chosen.srt", release: "Chosen" },
    "en",
  ), false);
  assert.equal(savedFileMatch(
    { language: "en", source: "opensubtitles", fileName: "chosen.srt", release: "Chosen", hostKey: "os:9" },
    { key: "os:9", source: "opensubtitles", fileName: "chosen.srt", release: "Chosen" },
    "en",
  ), true);
});

test("a low quota asks before a download, and a saved file does not", () => {
  assert.equal(downloadNeedsConfirm({ saved: false, source: "opensubtitles", remaining: 1, signedIn: true, confirmed: false }), true);
  assert.equal(downloadNeedsConfirm({ saved: false, source: "opensubtitles", remaining: 5, signedIn: true, confirmed: false }), false);
  assert.equal(downloadNeedsConfirm({ saved: false, source: "opensubtitles", signedIn: false, confirmed: false }), true);
  assert.equal(downloadNeedsConfirm({ saved: false, source: "opensubtitles", signedIn: true, confirmed: false }), false);
  assert.equal(downloadNeedsConfirm({ saved: true, source: "opensubtitles", remaining: 1, signedIn: true, confirmed: false }), false);
  assert.equal(downloadNeedsConfirm({ saved: false, source: "subdl", remaining: 1, signedIn: true, confirmed: false }), false);
  assert.equal(downloadNeedsConfirm({ saved: false, source: "opensubtitles", remaining: 1, signedIn: true, confirmed: true }), false);
});

test("an embedded player keeps the page title and episode", () => {
  const frame = {
    site: "crunchyroll" as const,
    hostname: "static.crunchyroll.com",
    pageUrl: "https://static.crunchyroll.com/vilos-v2/web/vilos/player.html",
    kind: "unknown" as const,
    title: "static.crunchyroll.com",
    confidence: "low" as const,
    ask: true,
    reasons: [],
    sources: {},
  };
  const top = {
    ...frame,
    hostname: "crunchyroll.com",
    pageUrl: "https://www.crunchyroll.com/watch/G8WUNX744/harbor-lights",
    kind: "episode" as const,
    title: "Harbor Lights",
    season: 1,
    episode: 13,
    confidence: "high" as const,
    ask: false,
    sources: { series: "Harbor Lights" },
  };
  const merged = mergeFrameWithTop(frame, top);
  assert.equal(merged.title, "Harbor Lights");
  assert.equal(merged.season, 1);
  assert.equal(merged.episode, 13);
});

test("watch free and the episode number come off the tab title", () => {
  assert.equal(cleanBrowserTitle("The Gentlemen - S02E01 - Episode #2.1 watch free"), "The Gentlemen");
  const repaired = repairFromTab({
    site: "movie",
    hostname: "onlyflix.to",
    pageUrl: "https://onlyflix.to/episodes/the-gentlemen-s02e01-episode-2-1/",
    kind: "unknown",
    title: "The Gentlemen - S02E01 - Episode #2.1 watch free",
    confidence: "low",
    ask: true,
    reasons: [],
    sources: {},
  }, "https://onlyflix.to/episodes/the-gentlemen-s02e01-episode-2-1/", "The Gentlemen - S02E01 - Episode #2.1 watch free");
  assert.equal(repaired.title, "The Gentlemen");
  assert.equal(repaired.season, 2);
  assert.equal(repaired.episode, 1);
});

test("a Netflix tab name is not used when the player title is missing", () => {
  const repaired = repairFromTab({
    site: "movie",
    hostname: "netflix.com",
    pageUrl: "https://www.netflix.com/watch/70196252",
    kind: "unknown",
    title: "",
    confidence: "low",
    ask: true,
    reasons: [],
    sources: {},
  }, "https://www.netflix.com/watch/70196252", "Netflix");
  assert.equal(repaired.title, "");
  assert.notEqual(repaired.title, "Netflix");
});

test("a detected Netflix site name does not replace a show title", () => {
  const repaired = repairFromTab({
    site: "movie",
    hostname: "netflix.com",
    pageUrl: "https://www.netflix.com/watch/70196252",
    kind: "episode",
    title: "Breaking Bad",
    episode: 1,
    confidence: "low",
    ask: true,
    reasons: [],
    sources: { page: "Breaking Bad" },
  }, "https://www.netflix.com/watch/70196252", "Netflix");
  assert.equal(repaired.title, "Breaking Bad");
  assert.equal(repaired.episode, 1);
});

test("a saved top page is ignored when the episode address changes", () => {
  const top = {
    site: "crunchyroll" as const,
    hostname: "crunchyroll.com",
    pageUrl: "",
    kind: "episode" as const,
    title: "Harbor Lights",
    season: 1,
    episode: 12,
    confidence: "high" as const,
    ask: false,
    reasons: [],
    sources: {},
  };
  const episode13 = "https://www.crunchyroll.com/watch/NEW/harbor-lights";
  assert.equal(topPageStillCurrent(top, "https://www.crunchyroll.com/watch/OLD/harbor-lights", episode13), undefined);
  assert.equal(topPageStillCurrent({ ...top, pageUrl: "" }, undefined, episode13), undefined);
  assert.equal(topPageStillCurrent({ ...top, pageUrl: episode13 }, episode13, episode13)?.episode, 12);
});

test("an empty frame report keeps the player frame already found", () => {
  assert.deepEqual(mergeFrameOrigins(undefined, ["https://megacloud.tv"]), ["https://megacloud.tv"]);
  assert.deepEqual(mergeFrameOrigins(["https://megacloud.tv"], []), ["https://megacloud.tv"]);
  assert.deepEqual(mergeFrameOrigins(["https://megacloud.tv"], ["https://static.crunchyroll.com"]), ["https://static.crunchyroll.com"]);
});

test("automatic download keeps one file per host", () => {
  const ranked = [
    row({ key: "a", source: "opensubtitles" }),
    row({ key: "b", source: "opensubtitles" }),
    row({ key: "c", source: "subdl" }),
  ];
  assert.deepEqual(onePerHost(ranked).map((item) => item.key), ["a", "c"]);
});

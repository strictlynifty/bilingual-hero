import assert from "node:assert/strict";
import { test } from "node:test";
import { acquireFirstWorking } from "./acquire.ts";
import { chooseSubtitleSource } from "./ladder.ts";
import { trackMatchesRead } from "./languages.ts";
import { parseOpenSubtitlesDownload, parseOpenSubtitlesSearch } from "./opensubtitles.ts";
import { rankResults } from "./rank.ts";
import { parseSubdlSearch, subdlDownloadUrl } from "./subdl.ts";
import { resultMatchesTitle } from "./match.ts";
import { tokenizeSubtitle, runsToPlain } from "../render/sanitize.ts";

test("ladder prefers the site track, then kept files, then search", () => {
  assert.equal(chooseSubtitleSource({ siteTrackMatches: true, siteTrackAlreadyShowing: true, hasKept: true }), "site-showing");
  assert.equal(chooseSubtitleSource({ siteTrackMatches: true, siteTrackAlreadyShowing: false, hasKept: true }), "site-overlay");
  assert.equal(chooseSubtitleSource({ siteTrackMatches: false, siteTrackAlreadyShowing: false, hasKept: true }), "kept");
  assert.equal(chooseSubtitleSource({ siteTrackMatches: false, siteTrackAlreadyShowing: false, hasKept: false }), "search");
});

test("player language tags match the language the group reads", () => {
  assert.equal(trackMatchesRead("en", "en"), true);
  assert.equal(trackMatchesRead("en-US", "en"), true);
  assert.equal(trackMatchesRead("es-419", "es"), true);
  assert.equal(trackMatchesRead("es-MX", "es-419"), true);
  assert.equal(trackMatchesRead("es", "en"), false);
  assert.equal(trackMatchesRead("nl", "nl"), true);
});

test("OpenSubtitles search rows become results and the download body keeps the quota", () => {
  const results = parseOpenSubtitlesSearch({
    data: [{
      attributes: {
        language: "en",
        download_count: 40,
        hearing_impaired: false,
        release: "[SampleGroup] Harbor Lights - 06",
        url: "https://www.opensubtitles.com/en/subtitles/1",
        files: [{ file_id: 99, file_name: "tog.srt" }],
        feature_details: { season_number: 1, episode_number: 6 },
      },
    }],
  });
  assert.equal(results[0].fileId, 99);
  assert.equal(results[0].releaseGroup, "SampleGroup");
  assert.equal(results[0].episode, 6);
  const quota = parseOpenSubtitlesDownload({
    link: "https://www.opensubtitles.com/download/abc/file.srt",
    remaining: 4,
    reset_time_utc: "2026-12-14T00:00:00.000Z",
  });
  assert.equal(quota.remaining, 4);
  assert.match(quota.resetTimeUtc ?? "", /2026-12-14/);
});

test("SubDL rows keep the host page and a download URL", () => {
  const results = parseSubdlSearch({
    status: true,
    subtitles: [{
      release_name: "[SampleGroup] Harbor Lights - 06",
      lang: "english",
      url: "/subtitle/sd/harbor.zip",
      subtitlePage: "https://example.com/subtitles/harbor-lights",
      season: 1,
      episode: 6,
    }],
  });
  assert.equal(results[0].source, "subdl");
  assert.equal(results[0].language, "en");
  assert.equal(results[0].pageUrl, "https://example.com/subtitles/harbor-lights");
  assert.equal(subdlDownloadUrl(results[0].subdlPath ?? ""), "https://dl.subdl.com/subtitle/sd/harbor.zip");
  const grouped = parseSubdlSearch({
    results: [
      { name: "Harbor Lights", subtitles: [{ release_name: "[OtherGroup] North Pier - 13", lang: "english", url: "/subtitle/pier.zip", episode: 13, season: 1 }] },
      { name: "Lights Eater", subtitles: [{ release_name: "Lights Eater - 13", lang: "english", url: "/subtitle/eater.zip", episode: 13, season: 1 }] },
    ],
  }, 13);
  assert.equal(resultMatchesTitle(grouped[0], "Harbor Lights"), true);
  assert.equal(resultMatchesTitle(grouped[1], "Harbor Lights"), false);
  const documented = parseSubdlSearch({
    status: true,
    results: [{ sd_id: 97860, name: "Harbor Lights", original_name: "North Pier" }],
    subtitles: [{ release_name: "[OtherGroup] North Pier - 13", lang: "english", url: "/subtitle/pier.zip", episode: 13, season: 1 }],
  }, 13);
  assert.equal(resultMatchesTitle(documented[0], "Harbor Lights"), true);
  assert.equal(documented[0].featureTitle?.includes("North Pier"), true);
});

test("Breaking Bad S1E1 keeps that season and a season pack, and drops other seasons", () => {
  const results = parseSubdlSearch({
    subtitles: [
      { release_name: "Breaking Bad S01E01 Pilot", url: "/s1e1.zip", season: 1, episode: 1 },
      { release_name: "Breaking Bad S02E01", url: "/s2e1.zip", season: 2, episode: 1 },
      { release_name: "Breaking Bad S03E01", url: "/s3e1.zip", season: 3, episode: 1 },
      { release_name: "Breaking Bad S05E01", url: "/s5e1.zip", season: 5, episode: 1 },
      { release_name: "Breaking.Bad.S05E01.720p", url: "/s5name.zip" },
      { release_name: "Breaking Bad S01 Complete", url: "/s1pack.zip", season: 1, full_season: true },
      { release_name: "Breaking Bad Season 1", url: "/s1word.zip", full_season: true },
      { release_name: "Breaking Bad - 01", url: "/seasonless.zip" },
      { release_name: "Breaking Bad Season 5 Complete", url: "/s5pack.zip", season: 5, full_season: true },
      { release_name: "Breaking Bad S01E01", url: "/subtitle/sd/pilot.zip?api_key=SECRET123#part", season: 1, episode: 1 },
    ],
  }, 1, 1);
  assert.deepEqual(results.map((row) => row.release), [
    "Breaking Bad S01E01 Pilot",
    "Breaking Bad S01 Complete",
    "Breaking Bad Season 1",
    "Breaking Bad - 01",
    "Breaking Bad S01E01",
  ]);
  const named = results.find((row) => row.url === undefined);
  assert.equal(results.some((row) => /S0?[235]E0?1|Season 5/i.test(row.release)), false);
  assert.equal(results.at(-1)?.fileName, "pilot.zip");
  assert.equal(results.some((row) => row.fileName.includes("SECRET123") || row.fileName.includes("api_key") || row.fileName.includes("?") || row.fileName.includes("#")), false);
});

test("ranking prefers the remembered release, then a human file", () => {
  const ranked = rankResults([
    { key: "a", source: "opensubtitles", language: "en", release: "random", releaseGroup: "", fileName: "a.srt", hearingImpaired: false, machineTranslated: false, aiTranslated: true, downloads: 5, pageUrl: "https://example.com/a" },
    { key: "b", source: "subdl", language: "en", release: "[SampleGroup] ep", releaseGroup: "SampleGroup", fileName: "b.ass", hearingImpaired: false, machineTranslated: false, aiTranslated: false, downloads: 2, pageUrl: "https://example.com/b" },
    { key: "c", source: "opensubtitles", language: "en", release: "hi", releaseGroup: "", fileName: "c.srt", hearingImpaired: true, machineTranslated: false, aiTranslated: false, downloads: 100, pageUrl: "https://example.com/c" },
  ], { read: "en", fallbacks: [], releaseGroup: "SampleGroup", hearingImpaired: "exclude" });
  assert.equal(ranked[0].key, "b");
  assert.equal(ranked.some((item) => item.hearingImpaired), false);
});

test("a quota failure falls through to the next host", async () => {
  const calls: string[] = [];
  const outcome = await acquireFirstWorking([
    { key: "os", source: "opensubtitles", language: "en", release: "a", releaseGroup: "", fileName: "a.srt", hearingImpaired: false, machineTranslated: false, aiTranslated: false, downloads: 1, pageUrl: "https://example.com" },
    { key: "sub", source: "subdl", language: "en", release: "b", releaseGroup: "", fileName: "b.ass", hearingImpaired: false, machineTranslated: false, aiTranslated: false, downloads: 1, pageUrl: "https://subdl.com" },
  ], async (result) => {
    calls.push(result.source);
    if (result.source === "opensubtitles") return { ok: false, quotaExhausted: true, reason: "OpenSubtitles quota is used up." };
    return { ok: true };
  });
  assert.deepEqual(calls, ["opensubtitles", "subdl"]);
  assert.equal("result" in outcome && outcome.result.source, "subdl");
});

test("subtitle text with an img tag stays text", () => {
  const runs = tokenizeSubtitle('Hello <i>there</i> <img src=x onerror="alert(1)">');
  const plain = runsToPlain(runs);
  assert.match(plain, /<img/);
  const serialized = JSON.stringify(runs);
  assert.equal(serialized.includes('"type":"italic"'), true);
  assert.equal(serialized.includes("onerror") && !serialized.includes('"tag":"img"'), true);
});

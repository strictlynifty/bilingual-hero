import { opensubtitlesSearchUrl } from "./opensubtitles.ts";
import { subdlSearchPage } from "./subdl.ts";

export interface ManualLink {
  name: string;
  url: string;
}

export function searchItYourself(query: string, language: string, season?: number, episode?: number): ManualLink[] {
  const q = query.trim();
  const addic7ed = new URL("https://www.addic7ed.com/search.php");
  addic7ed.searchParams.set("search", q);
  addic7ed.searchParams.set("Submit", "Search");
  const subtitleVideo = new URL("https://subtitle.video/");
  if (q) subtitleVideo.searchParams.set("q", q);
  return [
    { name: "OpenSubtitles", url: opensubtitlesSearchUrl(q, language, season, episode) },
    { name: "SubDL", url: subdlSearchPage(q) },
    { name: "SubtitleVideo", url: subtitleVideo.toString() },
    { name: "Addic7ed", url: addic7ed.toString() },
  ];
}

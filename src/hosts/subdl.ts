import type { HostResult } from "../shared/types.ts";
import { releaseGroup } from "./languages.ts";

interface SubdlItem {
  release_name?: string;
  name?: string;
  lang?: string;
  language?: string;
  url?: string;
  subtitlePage?: string;
  season?: number;
  episode?: number;
  hi?: boolean;
  hearing_impaired?: boolean;
  full_season?: boolean;
  download_count?: number;
}

const LANG_TO_OS: Record<string, string> = {
  en: "en",
  english: "en",
  es: "es",
  spanish: "es",
  nl: "nl",
  dutch: "nl",
  pt: "pt-pt",
  portuguese: "pt-pt",
  ja: "ja",
  japanese: "ja",
  fr: "fr",
  french: "fr",
  de: "de",
  german: "de",
};

export function subdlEpisodeMatches(item: SubdlItem, episode?: number): boolean {
  if (episode == null) return !item.full_season;
  const name = `${item.release_name || ""} ${item.name || ""}`;
  if (item.full_season) {
    const range = name.match(/(\d+)\s*[-–]\s*(\d+)/);
    return Boolean(range && Number(range[1]) <= episode && episode <= Number(range[2]) && /complete|batch|season/i.test(name));
  }
  if (subdlNameHasEpisode(name, episode)) return true;
  if (item.episode === episode && !/\s-\s\d+/.test(name)) return true;
  return false;
}

function subdlNameHasEpisode(name: string, episode: number): boolean {
  const patterns = [
    new RegExp(`(?:^|[^0-9])S\\d{1,2}E0?${episode}(?:[^0-9]|$)`, "i"),
    new RegExp(`(?:^|[^\\d])(?:E|EP|Episode|Episodio)\\s*0?${episode}(?:[^0-9]|$)`, "i"),
    new RegExp(`\\s-\\s0?${episode}(?:\\s|\\[|$)`),
  ];
  return patterns.some((pattern) => pattern.test(name));
}

interface SubdlShow {
  name?: string;
  original_name?: string;
  subtitles?: SubdlItem[];
}

function showLabel(show?: SubdlShow): string {
  if (!show) return "";
  return [show.name, show.original_name].filter(Boolean).join(" ");
}

export function parseSubdlSearch(payload: unknown, episode?: number): HostResult[] {
  const body = payload as {
    subtitles?: SubdlItem[];
    results?: SubdlShow[];
  };
  const groups: Array<{ name?: string; items: SubdlItem[] }> = [];
  const nested = body.results?.some((group) => group.subtitles?.length);
  if (nested) {
    for (const group of body.results ?? []) groups.push({ name: showLabel(group), items: group.subtitles ?? [] });
  } else if (body.subtitles?.length) {
    // The documented reply lists shows in results and that show's files in subtitles.
    groups.push({ name: showLabel(body.results?.[0]), items: body.subtitles });
  }
  const results: HostResult[] = [];
  for (const group of groups) {
    for (const item of group.items) {
      if (!item.url || !subdlEpisodeMatches(item, episode)) continue;
      const release = item.release_name || item.name || "SubDL subtitle";
      const language = normalizeSubdlLang(item.language || item.lang || "");
      results.push({
        key: `subdl:${item.url}`,
        source: "subdl",
        language,
        release,
        releaseGroup: releaseGroup(release),
        fileName: fileNameFromPath(item.url, release),
        hearingImpaired: Boolean(item.hi || item.hearing_impaired),
        machineTranslated: false,
        aiTranslated: /machine|translated by ai|\bai\b/i.test(release),
        downloads: item.download_count ?? 0,
        pageUrl: item.subtitlePage || "https://subdl.com",
        subdlPath: item.url,
        season: item.season,
        episode: item.episode,
        featureTitle: group.name || "",
      });
    }
  }
  return results;
}

export function subdlDownloadUrl(path: string): string {
  if (path.startsWith("https://") || path.startsWith("http://")) return path;
  if (path.startsWith("//")) return `https:${path}`;
  return `https://dl.subdl.com${path.startsWith("/") ? "" : "/"}${path}`;
}

export function subdlSearchPage(query: string): string {
  return `https://subdl.com/search?query=${encodeURIComponent(query)}`;
}

function normalizeSubdlLang(value: string): string {
  const key = value.trim().toLowerCase();
  return LANG_TO_OS[key] ?? key.slice(0, 2);
}

function fileNameFromPath(path: string, release: string): string {
  const base = path.split("/").pop() || "";
  if (/\.(srt|vtt|ass|ssa|zip)$/i.test(base)) return decodeURIComponent(base);
  const safe = release.replace(/[<>:"/\\|?*]/g, "").trim() || "subtitle";
  return `${safe}.zip`;
}

import type { ParsedFile } from "./parse-file.ts";

/**
 * Choose one file from a season pack.
 * S01E01, 1x01, and E01 outrank a bare number, and the 01 in S01 is not episode 1.
 */
export function pickParsed(files: ParsedFile[], episode?: number, season?: number): ParsedFile {
  if (files.length === 1) return files[0];
  if (episode != null) {
    const ranked = files
      .map((file) => ({ file, score: episodeScore(file.name, episode, season) }))
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score || cueCount(b.file) - cueCount(a.file));
    if (ranked.length > 0) return ranked[0].file;
  }
  return [...files].sort((a, b) => cueCount(b) - cueCount(a))[0];
}

function cueCount(file: ParsedFile): number {
  return file.cues.filter((cue) => !cue.sign).length;
}

function episodeScore(name: string, episode: number, season?: number): number {
  const hits = seasonEpisodeHits(name);
  if (hits.length > 0) {
    const exact = hits.some((hit) => hit.episode === episode && (season == null || hit.season === season));
    if (!exact) return 0;
    if (season != null && hits.some((hit) => hit.season === season && hit.episode === episode)) return 100;
    return 90;
  }
  if (hasExplicitEpisode(name, episode)) return 60;
  if (hasBareEpisode(name, episode)) return 20;
  return 0;
}

function seasonEpisodeHits(name: string): Array<{ season: number; episode: number }> {
  const hits: Array<{ season: number; episode: number }> = [];
  const patterns = [
    /(?:^|[^0-9A-Z])S(\d{1,2})[\s._-]*E(\d{1,3})(?![0-9])/gi,
    /(?:^|[^0-9])(\d{1,2})x(\d{1,3})(?![0-9])/gi,
    /\bseason\s*(\d{1,2})\b[\s._-]*\bepisode\s*(\d{1,3})\b/gi,
  ];
  for (const pattern of patterns) {
    for (const match of name.matchAll(pattern)) {
      hits.push({ season: Number(match[1]), episode: Number(match[2]) });
    }
  }
  return hits;
}

function hasExplicitEpisode(name: string, episode: number): boolean {
  const pattern = new RegExp(`(?:^|[^A-Z0-9])(?:EPISODE|EPISODIO|EP|E)[\\s._-]*0*${episode}(?![0-9])`, "i");
  return pattern.test(name);
}

function hasBareEpisode(name: string, episode: number): boolean {
  const stripped = name
    .replace(/\bS\d{1,2}[\s._-]*E\d{1,3}\b/gi, " ")
    .replace(/\b\d{1,2}x\d{1,3}\b/gi, " ")
    .replace(/\bseason\s*\d{1,2}\b/gi, " ")
    .replace(/\b(?:episode|episodio|ep|e)\s*\d{1,3}\b/gi, " ");
  const pattern = new RegExp(`(?:^|[^0-9])0*${episode}(?![0-9])`, "i");
  return pattern.test(stripped);
}

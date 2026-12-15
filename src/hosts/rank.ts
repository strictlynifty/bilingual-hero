import type { HearingPref, HostResult } from "../shared/types.ts";
import { languageOption } from "./languages.ts";

export function rankResults(
  results: HostResult[],
  options: {
    read: string;
    fallbacks: string[];
    releaseGroup?: string;
    hearingImpaired: HearingPref;
    opensubtitlesRemaining?: number;
  },
): HostResult[] {
  const primary = languageOption(options.read)?.opensubtitles ?? options.read;
  const fallbackOrder = options.fallbacks.map((code) => languageOption(code)?.opensubtitles ?? code);
  const wantedGroup = (options.releaseGroup ?? "").toLowerCase();

  const filtered = results.filter((result) => {
    if (options.hearingImpaired === "exclude" && result.hearingImpaired) return false;
    if (options.hearingImpaired === "only" && !result.hearingImpaired) return false;
    if (result.source === "opensubtitles" && options.opensubtitlesRemaining === 0) return false;
    return true;
  });

  return filtered
    .map((result) => ({ result, score: scoreResult(result, primary, fallbackOrder, wantedGroup) }))
    .sort((a, b) => b.score - a.score || b.result.downloads - a.result.downloads)
    .map((item) => item.result);
}

function scoreResult(result: HostResult, primary: string, fallbacks: string[], wantedGroup: string): number {
  let score = 0;
  const lang = result.language.toLowerCase();
  if (lang === primary || lang.startsWith(primary)) score += 1000;
  else {
    const index = fallbacks.findIndex((code) => lang === code || lang.startsWith(code));
    score += index >= 0 ? 400 - index * 20 : 0;
  }
  if (wantedGroup && result.releaseGroup.toLowerCase() === wantedGroup.toLowerCase()) score += 500;
  else if (wantedGroup && result.release.toLowerCase().includes(wantedGroup.toLowerCase())) score += 500;
  if (!result.machineTranslated && !result.aiTranslated) score += 120;
  else if (!result.machineTranslated) score += 40;
  score += Math.min(80, Math.log10(result.downloads + 1) * 20);
  return score;
}

import { normalizeTitle } from "../detect/normalize.ts";
import type { Detection, HostResult } from "../shared/types.ts";

/** True when a host row is this show, not another series that shares a word. */
export function resultMatchesTitle(result: HostResult, title: string): boolean {
  const wanted = normalizeTitle(title || "");
  if (!wanted) return false;
  const hay = normalizeTitle(`${result.featureTitle || ""} ${result.release || ""} ${result.fileName || ""}`);
  if (!hay) return false;
  if (hay === wanted) return true;
  const escaped = wanted.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^| )${escaped}(?: |$)`).test(hay);
}

export function resultMatchesRequest(
  result: HostResult,
  detection: Pick<Detection, "title" | "season" | "episode">,
  options?: { trustHost?: boolean },
): boolean {
  if (!options?.trustHost && !result.scopedById && !resultMatchesTitle(result, detection.title)) return false;
  if (detection.episode != null && result.episode != null && result.episode !== 0 && result.episode !== detection.episode) {
    return false;
  }
  if (detection.season != null && result.season != null && result.season !== 0 && result.season !== detection.season) {
    return false;
  }
  return true;
}

/** Ask before an OpenSubtitles download when few remain, or when nobody is signed in and the count is unknown. */
export function downloadNeedsConfirm(input: {
  saved: boolean;
  source: string;
  remaining?: number;
  signedIn: boolean;
  confirmed: boolean;
}): boolean {
  if (input.saved || input.confirmed || input.source !== "opensubtitles") return false;
  if (input.remaining != null) return input.remaining <= 2;
  return !input.signedIn;
}

/** One file per host. The list can show the rest without downloading them. */
export function onePerHost(ranked: HostResult[]): HostResult[] {
  const seen = new Set<string>();
  const chosen: HostResult[] = [];
  for (const result of ranked) {
    if (seen.has(result.source)) continue;
    seen.add(result.source);
    chosen.push(result);
  }
  return chosen;
}

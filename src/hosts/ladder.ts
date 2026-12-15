export type LadderStep = "site-showing" | "site-overlay" | "kept" | "search";

/**
 * The fallback ladder: the site's own track, then a file kept on this device,
 * then a host search. Site captions that are already showing stay as they are.
 */
export function chooseSubtitleSource(input: {
  siteTrackMatches: boolean;
  siteTrackAlreadyShowing: boolean;
  hasKept: boolean;
}): LadderStep {
  if (input.siteTrackMatches && input.siteTrackAlreadyShowing) return "site-showing";
  if (input.siteTrackMatches) return "site-overlay";
  if (input.hasKept) return "kept";
  return "search";
}

import type { Detection, TitleParts } from "../shared/types.ts";
import { extractTitleParts, looksLikeAd, normalizeTitle, parseWatchUrl, siteToken, titlesAgree } from "./normalize.ts";

export interface DetectInput {
  url: string;
  tabTitle: string;
  pageTexts: string[];
  /** Text taken from beside the player, after consent and hidden nodes are removed. */
  playerTexts?: string[];
  /** Title from a site player hook (Netflix, Disney+, Hulu). It wins over heading length. */
  hintedTitle?: string;
  /** Season and episode from the player, used when the control bar does not show them. */
  hintedSeason?: number;
  hintedEpisode?: number;
  /** Title read from the site's player API, not from a heading. */
  playerTitle?: string;
  /** The player API named the video that is actually playing. */
  playerTrusted?: boolean;
  seriesLinkText?: string;
  episodeLabel?: string;
}

export function detectTitle(input: DetectInput): Detection {
  const url = parseWatchUrl(input.url);
  let hostname = "";
  try {
    hostname = new URL(input.url).hostname.replace(/^www\./, "");
  } catch {
    hostname = "";
  }
  const site = url.crunchyroll ? "crunchyroll" : "movie";
  const tab = tabIsGeneric(input.tabTitle, hostname)
    ? { title: "", useless: true }
    : extractTitleParts(input.tabTitle, hostname);
  const pageBits = input.pageTexts
    .filter((text) => text && !looksLikeAd(text) && !looksLikeConsent(text))
    .map((text) => extractTitleParts(text, hostname));
  const playerBits = (input.playerTexts ?? [])
    .filter((text) => text && !looksLikeAd(text) && !looksLikeConsent(text))
    .map((text) => extractTitleParts(text, hostname));
  const series = input.seriesLinkText && !looksLikeConsent(input.seriesLinkText)
    ? extractTitleParts(input.seriesLinkText, hostname)
    : undefined;
  const hinted = input.hintedTitle && !looksLikeConsent(input.hintedTitle)
    ? extractTitleParts(input.hintedTitle, hostname)
    : undefined;
  const label = input.episodeLabel ? extractTitleParts(input.episodeLabel, hostname) : undefined;
  const slug = url.slugTitle ? extractTitleParts(url.slugTitle, hostname) : undefined;
  const playerTitle = input.playerTitle && !looksLikeConsent(input.playerTitle)
    ? extractTitleParts(input.playerTitle, hostname)
    : undefined;

  const pageTitle = pickPageTitle(pageBits, series, tab, hinted, playerBits, hostname);
  const urlEpisodeKnown = url.season != null && url.episode != null;
  const season = urlEpisodeKnown
    ? url.season
    : firstNumber(input.hintedSeason, label?.season, pageSeason(pageBits), tab.season, url.season, series?.season);
  const episode = urlEpisodeKnown
    ? url.episode
    : firstNumber(input.hintedEpisode, label?.episode, pageEpisode(pageBits), url.episode, tab.episode, series?.episode);
  const episodeName = label?.episodeName || pageEpisodeName(pageBits) || tab.episodeName;
  const year = firstNumber(pageTitle?.year, tab.year, slug?.year);

  let title = "";
  const reasons: string[] = [];
  if (site === "crunchyroll" && series && !series.useless && series.title) {
    title = series.title;
    reasons.push("Series name from the series link.");
  } else if (pageTitle && !pageTitle.useless && pageTitle.title && !(!tab.useless && tab.title && !titlesAgree(tab.title, pageTitle.title))) {
    title = pageTitle.title;
    reasons.push("Title from the text on or near the player.");
  } else if (!tab.useless && tab.title) {
    title = tab.title;
    reasons.push("Title from the tab.");
  } else if (slug && !slug.useless && slug.title) {
    title = slug.title;
    reasons.push("Title from the address.");
  }

  const tabUseful = !tab.useless && Boolean(tab.title);
  const pageUseful = Boolean(pageTitle && !pageTitle.useless && pageTitle.title);
  const slugUseful = Boolean(slug && !slug.useless && slug.title);
  const seriesUseful = Boolean(series && !series.useless && series.title);

  const agreements: string[] = [];
  if (tabUseful && pageUseful && titlesAgree(tab.title, pageTitle!.title)) agreements.push("tab and page");
  if (tabUseful && slugUseful && titlesAgree(tab.title, slug!.title)) agreements.push("tab and address");
  if (pageUseful && slugUseful && titlesAgree(pageTitle!.title, slug!.title)) agreements.push("page and address");
  if (seriesUseful && tabUseful && titlesAgree(series!.title, tab.title)) agreements.push("series link and tab");
  if (seriesUseful && pageUseful && titlesAgree(series!.title, pageTitle!.title)) agreements.push("series link and page");

  const episodeConflict = urlEpisodeKnown ? false : conflicts(numberList(input.hintedEpisode, label?.episode, pageEpisode(pageBits), url.episode, tab.episode));
  const seasonConflict = urlEpisodeKnown ? false : conflicts(numberList(input.hintedSeason, label?.season, pageSeason(pageBits), url.season, tab.season));

  let kind: Detection["kind"] = "unknown";
  if (episode != null || url.kindHint === "episode" || site === "crunchyroll") kind = "episode";
  else if (url.kindHint === "movie" || pageBits.some((bit) => (bit.runtimeSeconds ?? 0) >= 60 * 40)) kind = "movie";
  else if (title) kind = "movie";

  const twoSources = agreements.length > 0;
  const playerNamed = Boolean(
    input.playerTrusted && usable(playerTitle, hostname) && title && titlesAgree(title, playerTitle!.title),
  );
  let ask = !twoSources || !title || episodeConflict || seasonConflict;
  if (playerNamed && !episodeConflict && !seasonConflict) {
    ask = false;
    reasons.push("Title from the player.");
  }
  if (kind === "episode" && episode != null && season == null) {
    if (playerNamed) {
      reasons.push("Season isn't listed. Search uses the episode number only.");
    } else {
      ask = true;
      reasons.push("Episode number is on the page, season is not.");
    }
  }
  if (tabUseful && !pageUseful && !slugUseful && !seriesUseful) {
    ask = true;
    reasons.push("Only the tab title was found, so it isn't used on its own.");
  }
  if (!title) {
    ask = true;
    reasons.push("No title yet. Type the title if it stays blank.");
  }
  if (episodeConflict) reasons.push("The episode numbers on the page don't match.");
  if (seasonConflict) reasons.push("The season numbers on the page don't match.");
  if (twoSources && !ask) reasons.push(`Sources agree (${agreements.join(", ")}).`);
  if (ask && title && twoSources && !episodeConflict && !seasonConflict && !(kind === "episode" && episode != null && season == null)) {
    reasons.push("Sources disagree or a source is missing.");
  }

  const confidence = ask ? "low" : "high";
  return {
    site,
    hostname,
    pageUrl: input.url,
    kind,
    title,
    year,
    season,
    episode,
    episodeName,
    confidence,
    ask,
    reasons,
    addressNumber: url.numericId,
    sources: {
      tab: tabUseful ? tab.title : undefined,
      page: pageUseful ? pageTitle!.title : undefined,
      url: slugUseful ? slug!.title : undefined,
      series: seriesUseful ? series!.title : undefined,
    },
  };
}

export function episodeIdentity(detection: Pick<Detection, "title" | "season" | "episode" | "kind">, language: string): string {
  const title = detection.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return [title, detection.kind, detection.season ?? "", detection.episode ?? "", language].join("|");
}

export function seriesMemoryKey(detection: Pick<Detection, "hostname" | "title">): string {
  const title = detection.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return `${detection.hostname}|${title}`;
}

/** Cookie banners, consent dialogs, and privacy copy are not titles. */
export function looksLikeConsent(text: string): boolean {
  return /\b(cookies?|consent|privacy|preferences|performance and functionality|strictly necessary|targeting|manage settings)\b/i.test(text);
}

function looksLikePlayerChrome(text: string): boolean {
  const compact = String(text || "").replace(/\s+/g, "");
  if (/quality/i.test(compact) && /(server|auto)/i.test(compact)) return true;
  if (!/\s/.test(text) && compact.length > 24 && /[a-z][A-Z]/.test(text)) return true;
  if ((compact.match(/[A-Z][a-z]+/g) || []).length >= 4 && !/\s/.test(text)) return true;
  return false;
}

function usable(bit: TitleParts | undefined, hostname = ""): bit is TitleParts {
  return Boolean(
    bit && bit.title && !bit.useless && !looksLikePlayerChrome(bit.title) && !looksLikeConsent(bit.title) && !tabIsGeneric(bit.title, hostname),
  );
}

function pickPageTitle(
  bits: TitleParts[],
  series: TitleParts | undefined,
  tab: TitleParts,
  hinted: TitleParts | undefined,
  playerBits: TitleParts[],
  hostname = "",
): TitleParts | undefined {
  if (usable(series, hostname)) return series;
  if (usable(hinted, hostname)) return hinted;
  const titled = bits.filter((bit) => usable(bit, hostname));
  const near = playerBits.filter((bit) => usable(bit, hostname));
  if (!tab.useless && tab.title) {
    const agreed = [...near, ...titled].filter((bit) => titlesAgree(bit.title, tab.title));
    if (agreed.length) {
      agreed.sort((a, b) => scoreTitle(b) - scoreTitle(a));
      return agreed[0];
    }
  }
  // Nothing matched the tab. A single near-player line can still be the title.
  // Several unverified headings are not ranked by length; the field stays empty.
  if (near.length) {
    const picked = pickUnverified(near);
    if (picked) return picked;
  }
  return pickUnverified(titled);
}

function pickUnverified(candidates: TitleParts[]): TitleParts | undefined {
  if (candidates.length === 1) return candidates[0];
  const marked = candidates.filter((bit) => bit.season != null || bit.episode != null || bit.year != null);
  if (marked.length === 1) return marked[0];
  return undefined;
}

function scoreTitle(bit: TitleParts): number {
  let score = bit.title.length;
  if (bit.season != null) score += 20;
  if (bit.episode != null) score += 20;
  if (bit.year) score += 5;
  return score;
}

function pageSeason(bits: TitleParts[]): number | undefined {
  return bits.find((bit) => bit.season != null)?.season;
}

function pageEpisode(bits: TitleParts[]): number | undefined {
  return bits.find((bit) => bit.episode != null)?.episode;
}

function pageEpisodeName(bits: TitleParts[]): string | undefined {
  return bits.find((bit) => bit.episodeName)?.episodeName;
}

function firstNumber(...values: Array<number | undefined>): number | undefined {
  return values.find((value) => value != null);
}

function numberList(...values: Array<number | undefined>): number[] {
  return values.filter((value): value is number => value != null);
}

function conflicts(values: number[]): boolean {
  return new Set(values).size > 1;
}

/** A tab that is only the site name, a tagline, or "Player" is not a title. */
export function tabIsGeneric(tabTitle: string, hostname: string): boolean {
  const norm = normalizeTitle(tabTitle);
  const token = normalizeTitle(siteToken(hostname));
  if (!norm) return true;
  if (norm === "player" || norm === "watch" || norm === token) return true;
  const tabCompact = norm.replace(/ /g, "");
  const tokenCompact = token.replace(/ /g, "");
  if (tokenCompact && tabCompact === tokenCompact) return true;
  // "Disney+" against disneyplus.com, and the same shape for other site-name tabs.
  if (tokenCompact && tabCompact.length >= 4 && tabCompact.length <= tokenCompact.length && tokenCompact.startsWith(tabCompact)) return true;
  if (/stream movies|tv shows and anime|tv shows anime/.test(norm) && token && norm.includes(token)) return true;
  if (token && norm.startsWith(token) && !/\d/.test(tabTitle) && !/\b(season|episode|episodio)\b/i.test(tabTitle)) {
    return true;
  }
  return false;
}

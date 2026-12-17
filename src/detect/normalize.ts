import type { TitleParts, UrlInfo } from "../shared/types.ts";

export function normalizeTitle(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the|a|an)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function titlesAgree(a: string, b: string): boolean {
  const left = normalizeTitle(a);
  const right = normalizeTitle(b);
  if (!left || !right) return false;
  if (left === right) return true;
  if (left.length >= 4 && right.length >= 4) {
    const shorter = left.length <= right.length ? left : right;
    const longer = left.length <= right.length ? right : left;
    const escaped = shorter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(?:^| )${escaped}(?: |$)`).test(longer)) return true;
  }
  return false;
}

export function siteToken(hostname: string): string {
  return hostname.replace(/^www\./, "").split(".")[0] ?? "";
}

const AD_TEXT = /\b(skip ad|visit site|advertisement|ad blocker|adblock|subscribe|popup)\b/i;

export function looksLikeAd(text: string): boolean {
  return AD_TEXT.test(text);
}

export function extractTitleParts(raw: string, hostname = ""): TitleParts {
  let text = raw.replace(/\s+/g, " ").trim();
  if (!text || looksLikeAd(text)) return emptyParts();
  if (/^\d+\s*h(?:\s*\d+\s*m)?$/i.test(text) || /^\d+\s*m$/i.test(text)) {
    return { ...emptyParts(), runtimeSeconds: runtimeToSeconds(text), useless: true };
  }

  text = text.replace(/\s+[-–—|·]\s+ver en\b.*$/i, "");
  text = text.replace(/\s+[-–—|·]\s+watch on\b.*$/i, "");
  text = text.replace(/\s+online free(?:\s+in\s+hd)?\b.*$/i, "");
  text = text.replace(/\s+watch free\b.*$/i, "");
  text = text.replace(/\s+full movie\b/gi, "");
  text = text.replace(/\s+[-–—|·]\s+(?:movie|tv show|tv|series)\s*$/i, "");
  text = stripSiteSuffix(text, siteToken(hostname));
  text = text.replace(/^(?:watch|binging|you'?re watching)\s*[:\-]?\s+/i, "");
  text = text.replace(/([^\s])S(\d{1,2})\s*[·.|-]?\s*E(\d{1,3})\b/gi, "$1 S$2 E$3");
  text = text.replace(/\s+[-–—|·]\s*$/g, "").trim();

  let year: number | undefined;
  const yearMatch = text.match(/\((19|20)\d{2}\)/);
  if (yearMatch) {
    year = Number(yearMatch[0].slice(1, -1));
    text = text.replace(yearMatch[0], " ").replace(/\s+/g, " ").trim();
  } else {
    const trailingYear = text.match(/\b(19|20)\d{2}$/);
    if (trailingYear && text.length > trailingYear[0].length + 2) {
      year = Number(trailingYear[0]);
      text = text.slice(0, -trailingYear[0].length).replace(/[-–—,:\s]+$/g, "").trim();
    }
  }

  const missingSeason = text.match(/^(.*?)\bseason\s+episode\s+(\d{1,3})\b(?:\s*[-–—:]\s*(.+))?$/i);
  if (missingSeason) {
    return finish(cleanup(missingSeason[1]), {
      year,
      episode: Number(missingSeason[2]),
      episodeName: missingSeason[3] ? cleanup(missingSeason[3]) : undefined,
    }, hostname);
  }

  const seasonEpisode = matchSeasonEpisode(text);
  if (seasonEpisode) {
    return finish(seasonEpisode.title, {
      year,
      season: seasonEpisode.season,
      episode: seasonEpisode.episode,
      episodeName: seasonEpisode.episodeName,
    }, hostname);
  }

  const seasonOnly = text.match(/\b(?:season|temporada)\s+(\d{1,2})\b/i);
  let seasonHint: number | undefined;
  if (seasonOnly) {
    seasonHint = Number(seasonOnly[1]);
    text = cleanup(text.replace(seasonOnly[0], " "));
  }

  const onlyEpisode = text.match(/^(?:e|ep|episode|episodio)\s*(\d{1,3})\b(?:\s*[-–—:.]\s*(.+))?$/i);
  if (onlyEpisode) {
    return finish("", {
      year,
      episode: Number(onlyEpisode[1]),
      episodeName: onlyEpisode[2] ? cleanup(onlyEpisode[2]) : undefined,
    }, hostname);
  }

  return finish(cleanup(text), { year, season: seasonHint }, hostname);
}

export function parseWatchUrl(raw: string): UrlInfo {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { crunchyroll: false };
  }
  const path = decodeURIComponent(url.pathname);
  const host = url.hostname.toLowerCase();
  if (host.endsWith("crunchyroll.com")) {
    return { crunchyroll: true, kindHint: path.includes("/watch/") ? "episode" : undefined };
  }
  const info: UrlInfo = { crunchyroll: false };
  const type = (url.searchParams.get("type") ?? "").toLowerCase();
  if (type === "movie") info.kindHint = "movie";
  if (type === "tv" || type === "series") info.kindHint = "episode";

  let match = path.match(/\/tv\/(\d+)\/(\d+)\/(\d+)/i);
  if (match) {
    info.numericId = Number(match[1]);
    info.season = Number(match[2]);
    info.episode = Number(match[3]);
    info.kindHint = "episode";
    return info;
  }
  match = path.match(/s(\d{1,2})e(\d{1,3})/i);
  if (match) {
    info.season = Number(match[1]);
    info.episode = Number(match[2]);
    info.kindHint = "episode";
  }
  match = path.match(/season-(\d+)-episode-(\d+)/i);
  if (match) {
    info.season = Number(match[1]);
    info.episode = Number(match[2]);
    info.kindHint = "episode";
  }
  match = path.match(/\/(\d{2,8})-([a-z0-9]+(?:-[a-z0-9]+)*)/i);
    if (match) {
      info.numericId = Number(match[1]);
      info.slugTitle = cleanSlug(match[2]);
    }
    if (!info.slugTitle) {
      match = path.match(/\/(?:movies?|tv|shows?|watch|play)\/(\d{2,8})\/([a-z0-9]+(?:[-_][a-z0-9]+)*)/i);
      if (match) {
        info.numericId = Number(match[1]);
        info.slugTitle = cleanSlug(match[2]);
      }
    }
  const idParam = url.searchParams.get("id");
  if (idParam && /^\d{2,8}$/.test(idParam)) info.numericId = Number(idParam);
  if (!info.numericId) {
    match = path.match(/\/(?:play\/movie|movie|movies|watch|play)\/(\d{3,8})\/?$/i);
    if (match) info.numericId = Number(match[1]);
  }
  if (/\/tv\/|\/series\/|\/shows?\//i.test(path)) info.kindHint = info.kindHint ?? "episode";
  if (/\/movies?\b/i.test(path)) info.kindHint = info.kindHint ?? "movie";
  return info;
}

function matchSeasonEpisode(text: string): { title: string; season?: number; episode?: number; episodeName?: string } | null {
  const seasonWord = text.match(/^(.*?)(?:[:\s,|·\-–—]+)?\bseason\s+(\d{1,2})\s*[,:\-–—]?\s*episode\s+(\d{1,3})\b(?:\s*[-–—:]\s*(.+))?$/i);
  if (seasonWord && (seasonWord[1].trim() || true)) {
    return {
      title: cleanup(seasonWord[1]),
      season: Number(seasonWord[2]),
      episode: Number(seasonWord[3]),
      episodeName: seasonWord[4] ? cleanup(stripSiteish(seasonWord[4])) : undefined,
    };
  }
  const compact = text.match(/^(.*?)\bS(\d{1,2})\s*[·.|-]?\s*E(\d{1,3})\b(?:\s*[-–—:. ]\s*(.+))?$/i);
  if (compact) {
    return {
      title: cleanup(compact[1]),
      season: Number(compact[2]),
      episode: Number(compact[3]),
      episodeName: compact[4] ? cleanup(compact[4]) : undefined,
    };
  }
  const loose = text.match(/\bS(\d{1,2})\s*[·.|-]?\s*E(\d{1,3})\b/i);
  if (loose && text.length < 80) {
    const title = cleanup(text.slice(0, loose.index).replace(/[-–—:|/]+$/g, ""));
    const after = text.slice((loose.index ?? 0) + loose[0].length).replace(/^[-–—:.\s]+/, "");
    return {
      title,
      season: Number(loose[1]),
      episode: Number(loose[2]),
      episodeName: after ? cleanup(after) : undefined,
    };
  }
  return null;
}

function stripSiteSuffix(text: string, token: string): string {
  const parts = text.split(/\s+[-–—|·]\s+/);
  if (parts.length < 2) return text;
  const last = parts[parts.length - 1].trim();
  const tokenNorm = normalizeTitle(token);
  const lastNorm = normalizeTitle(last);
  const siteLike = Boolean(tokenNorm) && (lastNorm === tokenNorm || lastNorm.replace(/\s/g, "") === tokenNorm || tokenNorm.includes(lastNorm) || lastNorm.includes(tokenNorm));
  if (!siteLike) return text;
  return parts.slice(0, -1).join(" - ").trim();
}

function stripSiteish(text: string): string {
  return text.replace(/\s+[-–—|·]\s+[A-Za-z0-9]{2,18}$/g, "").trim();
}

function finish(title: string, extra: Partial<TitleParts>, hostname: string): TitleParts {
  const cleaned = cleanup(title);
  const token = normalizeTitle(siteToken(hostname));
  const norm = normalizeTitle(cleaned);
  const chromeLabel = /^(audio subtitles|audio and subtitles|quality|quality auto|auto|subtitles|settings|server)$/.test(norm);
  const useless = !norm || norm === "player" || norm === "watch" || norm === "video" || norm === "home" || chromeLabel || looksLikeHostname(cleaned) || (token.length > 2 && norm === token);
  return {
    title: cleaned,
    year: extra.year,
    season: extra.season,
    episode: extra.episode,
    episodeName: extra.episodeName,
    runtimeSeconds: extra.runtimeSeconds,
    useless,
  };
}

function cleanSlug(slug: string): string {
  return slug.replace(/[-_]+/g, " ").replace(/\bstreaming\b/gi, " ").replace(/\btrue\b/gi, " ").replace(/\s+/g, " ").trim();
}

export function looksLikeHostname(text: string): boolean {
  return /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(String(text || "").trim());
}

function cleanup(value: string): string {
  return value.replace(/^[\s\-–—|:·/]+|[\s\-–—|:·/]+$/g, "").replace(/\s+/g, " ").trim();
}

function emptyParts(): TitleParts {
  return { title: "", useless: true };
}

function runtimeToSeconds(text: string): number {
  const hours = text.match(/(\d+)\s*h/i);
  const mins = text.match(/(\d+)\s*m/i);
  return (hours ? Number(hours[1]) * 3600 : 0) + (mins ? Number(mins[1]) * 60 : 0);
}

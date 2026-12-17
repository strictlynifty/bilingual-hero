import type { Detection } from "../shared/types.ts";
import { tabIsGeneric } from "./detect.ts";
import { extractTitleParts, looksLikeHostname } from "./normalize.ts";

export function weakDetectedTitle(title: string): boolean {
  const value = String(title || "").trim();
  if (!value) return true;
  return looksLikeHostname(value);
}

export function cleanBrowserTitle(tabTitle: string): string {
  const parsed = extractTitleParts(tabTitle);
  let text = parsed.title || String(tabTitle || "").replace(/\s+/g, " ").trim();
  text = text.replace(/\s+watch free\b.*$/i, "");
  text = text.replace(/\s+online free(?:\s+in\s+hd)?\b.*$/i, "");
  const parts = text.split(/\s+[-–—|·]\s+/);
  if (parts.length > 1 && parts[parts.length - 1].trim().split(/\s+/).length <= 3) {
    text = parts.slice(0, -1).join(" - ").trim();
  }
  text = text.replace(/^(?:watch|binging|you'?re watching)\s*[:\-]?\s+/i, "");
  text = text.replace(/\((?:19|20)\d{2}\)/g, " ");
  text = text.replace(/\s+[-–—|·]\s+(?:movie|tv show|tv|series)\s*$/i, "");
  return text.replace(/\s+/g, " ").trim();
}

export function slugFromTabUrl(raw: string): string {
  try {
    const url = new URL(raw);
    const path = decodeURIComponent(url.pathname);
    let match = path.match(/\/(\d{2,8})-([a-z0-9]+(?:-[a-z0-9]+)*)/i);
    if (!match) {
      match = path.match(/\/(?:movies?|tv|shows?|watch|play|episodes?)\/(\d{2,8})\/([a-z0-9]+(?:[-_][a-z0-9]+)*)/i);
    }
    if (!match) {
      match = path.match(/\/(?:movies?|episodes?)\/([a-z0-9]+(?:-[a-z0-9]+)*)/i);
      if (match && !/^\d+$/.test(match[1])) {
        return cleanSlug(match[1]);
      }
      return "";
    }
    return cleanSlug(match[2]);
  } catch {
    return "";
  }
}

export function titlesLooselyAgree(a: string, b: string): boolean {
  const norm = (value: string) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\b(the|a|an)\b/g, " ").replace(/\s+/g, " ").trim();
  const left = norm(a);
  const right = norm(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  if (shorter.length < 4) return false;
  const escaped = shorter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^| )${escaped}(?: |$)`).test(longer);
}

function cleanSlug(slug: string): string {
  return slug.replace(/[-_]+/g, " ").replace(/\bstreaming\b/gi, " ").replace(/\btrue\b/gi, " ").replace(/\s+/g, " ").trim();
}

/** A top-page reading belongs to one address. A later episode must not reuse it. */
export function topPageStillCurrent(top: Detection | undefined, savedUrl: string | undefined, tabUrl: string): Detection | undefined {
  if (!top || !tabUrl) return undefined;
  const known = (top.pageUrl || savedUrl || "").trim();
  if (!known || known !== tabUrl) return undefined;
  return top;
}

/** Keep the page around the player when the frame that holds the video has a weak title. */
export function mergeFrameWithTop(frame: Detection, top?: Detection): Detection {
  if (!top) return frame;
  const frameWeak = weakDetectedTitle(frame.title);
  const topUseful = Boolean(top.title) && !weakDetectedTitle(top.title);
  const useTopTitle = frameWeak && topUseful;
  const season = frame.season ?? top.season;
  const episode = frame.episode ?? top.episode;
  const tookNumbers = frame.season == null && frame.episode == null && (season != null || episode != null);
  return {
    ...frame,
    title: useTopTitle ? top.title : frame.title,
    year: frame.year ?? top.year,
    season,
    episode,
    episodeName: frame.episodeName || top.episodeName,
    kind: tookNumbers && top.kind !== "unknown" ? top.kind : frame.kind,
    ask: useTopTitle ? top.ask : frame.ask,
    confidence: useTopTitle ? top.confidence : frame.confidence,
    reasons: useTopTitle
      ? [...top.reasons, "Title and episode come from the page around the player."]
      : frame.reasons,
    sources: {
      ...top.sources,
      ...frame.sources,
      series: frame.sources?.series || top.sources?.series,
      page: frame.sources?.page || top.sources?.page,
    },
  };
}

function hostOf(raw: string, fallback: string): string {
  try {
    return new URL(raw).hostname.replace(/^www\./, "");
  } catch {
    return fallback;
  }
}

/** Use the tab's title and address when the frame that holds the video has a weak title. */
export function repairFromTab(detection: Detection, tabUrl: string, tabTitleRaw: string): Detection {
  const host = hostOf(tabUrl, detection.hostname);
  if (detection.title && tabIsGeneric(detection.title, host)) {
    detection = { ...detection, title: "", ask: true, confidence: "low" };
  }
  const fromTitle = extractTitleParts(detection.title);
  if (fromTitle.title && (fromTitle.title !== detection.title || detection.season == null || detection.episode == null)) {
    detection = {
      ...detection,
      title: fromTitle.title || detection.title,
      season: detection.season ?? fromTitle.season,
      episode: detection.episode ?? fromTitle.episode,
    };
  }
  const tabParts = extractTitleParts(tabTitleRaw);
  const tabTitle = cleanBrowserTitle(tabTitleRaw);
  const slug = slugFromTabUrl(tabUrl);
  const tabUseful = Boolean(tabTitle) && !weakDetectedTitle(tabTitle) && !tabIsGeneric(tabTitleRaw, host) && !tabIsGeneric(tabTitle, host);
  let next = detection;
  if (weakDetectedTitle(detection.title)) {
    if (!tabUseful && !slug) {
      next = { ...detection, title: "", ask: true, confidence: "low" };
    } else {
      const title = tabUseful ? tabTitle : slug;
      const agree = Boolean(tabTitle && slug && titlesLooselyAgree(tabTitle, slug));
      next = {
        ...detection,
        title,
        ask: !agree,
        confidence: agree ? "high" : "low",
        reasons: agree
          ? ["Title from the tab.", "Sources agree (tab and address)."]
          : ["Title from the tab.", "Only the tab title was found, so it isn't used on its own."],
      };
    }
  } else if (tabUseful && !titlesLooselyAgree(detection.title, tabTitle)) {
    const slugAgrees = Boolean(slug && titlesLooselyAgree(tabTitle, slug));
    if (slugAgrees) {
      next = {
        ...detection,
        title: tabTitle,
        ask: false,
        confidence: "high",
        reasons: ["Title from the tab.", "Sources agree (tab and address)."],
      };
    }
  }
  let season = next.season;
  let episode = next.episode;
  let kind = next.kind;
  try {
    const match = decodeURIComponent(new URL(tabUrl).pathname).match(/\/tv\/\d+\/(\d{1,2})\/(\d{1,3})(?:\/|$)/i);
    if (match) {
      season = Number(match[1]);
      episode = Number(match[2]);
      kind = "episode";
    }
  } catch { /* keep the frame's numbers */ }
  if (season == null && tabParts.season != null) season = tabParts.season;
  if (episode == null && tabParts.episode != null) episode = tabParts.episode;
  let hostname = next.hostname;
  let pageUrl = next.pageUrl;
  try {
    const url = new URL(tabUrl);
    hostname = url.hostname.replace(/^www\./, "");
    pageUrl = tabUrl;
  } catch { /* keep the frame address */ }
  const titleTrusted = Boolean(next.title && !weakDetectedTitle(next.title) && tabTitle && titlesLooselyAgree(next.title, tabTitle));
  return {
    ...next,
    hostname,
    pageUrl,
    season,
    episode,
    kind: kind === "episode" || season != null ? (season != null && episode != null ? "episode" : next.kind) : next.kind,
    ask: season != null && episode != null && titleTrusted ? false : next.ask,
    confidence: season != null && episode != null && titleTrusted ? "high" : next.confidence,
  };
}

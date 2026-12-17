import { detectTitle, tabIsGeneric, type DetectInput } from "../detect/detect.ts";
import { looksLikeAd } from "../detect/normalize.ts";
import type { Detection, SiteTrackInfo } from "../shared/types.ts";

const AD_CLASS = /(^|[^a-z])(ads?|advert|sponsor|banner)([^a-z]|$)/i;

export interface PageRead {
  detection: Detection;
  tracks: SiteTrackInfo[];
  hasVideo: boolean;
  frameOrigins: string[];
  video: HTMLVideoElement | null;
}

/** Title, season, and episode read from the site player while its controls are hidden. */
export interface PlayerHint {
  title: string;
  season?: number;
  episode?: number;
}

export function readPage(doc: Document = document, player?: PlayerHint | null): PageRead {
  const video = largestVideo(doc);
  const input = collectInput(doc, video);
  if (player?.title) {
    input.playerTitle = player.title;
    input.playerTrusted = true;
    if (!input.hintedTitle) input.hintedTitle = player.title;
    if (player.season != null) input.hintedSeason = player.season;
    if (player.episode != null) input.hintedEpisode = player.episode;
  }
  return {
    detection: detectTitle(input),
    tracks: video ? readTracks(video) : [],
    hasVideo: Boolean(video),
    frameOrigins: video ? [] : playerFrameOrigins(doc),
    video,
  };
}

export function pageSignature(read: PageRead): string {
  const det = read.detection;
  return [det.pageUrl, det.title, det.season ?? "", det.episode ?? "", read.hasVideo ? "v" : "", read.tracks.map((track) => `${track.language}:${track.mode}`).join(",")].join("|");
}

/** Consent, cookie, and dialog containers. Headings inside these are not titles. */
const SKIP_SELECTORS = [
  "#onetrust-consent-sdk",
  "[id^='onetrust']",
  "[class*='onetrust']",
  "#ot-pc-content",
  "[role='dialog']",
  "[aria-modal='true']",
  "[id*='cookie' i]",
  "[class*='cookie' i]",
  "[class*='consent' i]",
];

function collectInput(doc: Document, video: HTMLVideoElement | null): DetectInput {
  const href = documentHref(doc);
  const hostname = hostnameOf(href);
  const pageTexts: string[] = [];
  const playerTexts: string[] = [];
  const push = (list: string[], value: string | null | undefined) => {
    const text = (value ?? "").replace(/\s+/g, " ").trim();
    if (!text || text.length > 220 || looksLikeAd(text)) return;
    if (!list.includes(text)) list.push(text);
  };
  for (const heading of doc.querySelectorAll("h1, h2, h3")) {
    const el = htmlElement(heading);
    if (!el || inSkippedContainer(el) || !isElementVisible(el)) continue;
    push(pageTexts, el.textContent);
  }
  if (video) {
    const rect = video.getBoundingClientRect();
    const nodes = doc.querySelectorAll("h1, h2, h3, h4, p, a, span, li, div");
    let seen = 0;
    for (const node of nodes) {
      if (seen++ > 2500) break;
      const el = htmlElement(node);
      if (!el) continue;
      if (el.childElementCount > 6) continue;
      if (isAdElement(el) || inSkippedContainer(el)) continue;
      const box = el.getBoundingClientRect();
      if (box.width < 8 || box.height < 8) continue;
      const near = box.bottom >= rect.top - 80 && box.top <= rect.bottom + 260 && box.right >= rect.left - 40 && box.left <= rect.right + 40;
      if (!near || !isElementVisible(el)) continue;
      push(pageTexts, el.textContent);
      push(playerTexts, el.textContent);
    }
  }
  const hintedRaw = siteTitleHint(doc, hostname);
  const netflix = hostname.endsWith("netflix.com") ? splitNetflixTitle(hintedRaw) : { title: hintedRaw, episodeLabel: "" };
  const hintedTitle = genericSiteTitle(netflix.title, hostname) ? "" : netflix.title;
  if (hintedTitle) push(pageTexts, hintedTitle);
  let seriesLinkText = "";
  let episodeLabel = "";
  if (hostname.endsWith("netflix.com")) {
    episodeLabel = netflix.episodeLabel || episodeHint(doc, hostname);
  }
  if (hostname.endsWith("crunchyroll.com")) {
    const link = [...doc.querySelectorAll('a[href*="/series/"]')].find((node) => {
      const el = htmlElement(node);
      return Boolean(el && !inSkippedContainer(el) && isElementVisible(el));
    });
    seriesLinkText = link?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    episodeLabel = pageTexts.find((text) => /^(?:E|Ep|Episode|Episodio)\s*\d+/i.test(text)) ?? "";
  }
  return {
    url: href,
    tabTitle: doc.title,
    pageTexts: pageTexts.slice(0, 40),
    playerTexts: playerTexts.slice(0, 40),
    hintedTitle,
    seriesLinkText,
    episodeLabel,
  };
}

function documentHref(doc: Document): string {
  try {
    const href = doc.defaultView?.location?.href;
    if (href && href !== "about:blank") return href;
  } catch { /* a frame whose location cannot be read */ }
  if (doc.URL && doc.URL !== "about:blank") return doc.URL;
  try {
    if (typeof location !== "undefined" && location.href && location.href !== "about:blank") return location.href;
  } catch { /* ignore */ }
  return "";
}

function hostnameOf(href: string): string {
  try {
    return new URL(href).hostname;
  } catch {
    return "";
  }
}

/** Player title hooks. Crunchyroll still uses its series link below. */
function titleSelectors(hostname: string): string[] {
  const host = hostname.replace(/^www\./, "");
  if (host.endsWith("netflix.com")) {
    return ['[data-uia="video-title"]', ".watch-video--player-view h4", ".watch-video h4"];
  }
  if (host.endsWith("disneyplus.com")) return ['[data-testid="playback-title"]', ".title-field", '[class*="title-field"]'];
  if (host.endsWith("hulu.com")) return [".PlayerMetadata__titleText", '[class*="PlayerMetadata"] [class*="titleText"]', '[class*="MetadataTitle"]'];
  return [];
}

function siteTitleHint(doc: Document, hostname: string): string {
  return hintText(doc, titleSelectors(hostname), true, hostname.endsWith("netflix.com"));
}

function episodeHint(doc: Document, hostname: string): string {
  const text = hintText(doc, ['[data-uia="episode-title"]', '[data-uia="video-episode"]'], true, hostname.endsWith("netflix.com"));
  return formatEpisodeLabel(text);
}

/**
 * Netflix keeps the show name in the player bar and often fades that bar,
 * or removes it from layout with display:none, until the pointer moves.
 * A visible hook wins. A faded hook still counts. On Netflix a display:none
 * player hook still counts, because that is the title, not a dialog.
 */
function hintText(doc: Document, selectors: string[], allowFaded: boolean, allowHidden = false): string {
  const found: HTMLElement[] = [];
  for (const selector of selectors) {
    let nodes: NodeListOf<Element>;
    try {
      nodes = doc.querySelectorAll(selector);
    } catch {
      continue;
    }
    for (const node of nodes) {
      const el = htmlElement(node);
      if (!el || inSkippedContainer(el)) continue;
      found.push(el);
    }
  }
  const visible = found.find((el) => isElementVisible(el) && hintLabel(el));
  if (visible) return hintLabel(visible);
  if (!allowFaded) return "";
  const faded = found.find((el) => !isDisplayNone(el) && hintLabel(el));
  if (faded) return hintLabel(faded);
  if (!allowHidden) return "";
  const hidden = found.find((el) => hintLabel(el));
  return hidden ? hintLabel(hidden) : "";
}

function hintLabel(el: HTMLElement): string {
  const text = spacedText(el);
  return text.length > 0 && text.length <= 220 ? text : "";
}

/** Child nodes such as <h4>Breaking Bad</h4><span>E1</span><span>Pilot</span> have no spaces between them. */
function spacedText(el: HTMLElement): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      const text = (node.textContent ?? "").replace(/\s+/g, " ").trim();
      if (text) parts.push(text);
      return;
    }
    if (node.nodeType !== 1) return;
    for (const child of node.childNodes) walk(child);
  };
  walk(el);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function splitNetflixTitle(raw: string): { title: string; episodeLabel: string } {
  const text = raw.replace(/\s+/g, " ").trim();
  const seasonEpisode = text.match(/^(.*?)\s+S(\d{1,2})\s*[:.\-]?\s*E(\d{1,3})\b(?:\s*[:.\-–—]?\s*(.+))?$/i);
  if (seasonEpisode && seasonEpisode[1].trim().length >= 2) {
    const name = seasonEpisode[4]?.trim();
    const label = name
      ? `S${seasonEpisode[2]} E${seasonEpisode[3]} - ${name}`
      : `S${seasonEpisode[2]} E${seasonEpisode[3]}`;
    return { title: seasonEpisode[1].trim(), episodeLabel: label };
  }
  const match = text.match(/^(.*?)\s+E(\d{1,3})\b(?:\s*[:.\-–—]?\s*(.+))?$/i);
  if (match && match[1].trim().length >= 2) {
    const name = match[3]?.trim();
    return { title: match[1].trim(), episodeLabel: name ? `E${match[2]} - ${name}` : `E${match[2]}` };
  }
  return { title: text, episodeLabel: "" };
}

function formatEpisodeLabel(raw: string): string {
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text) return "";
  const match = text.match(/^(?:E|Ep|Episode)\s*(\d{1,3})\b(?:\s*[:.\-–—]?\s*(.+))?$/i);
  if (!match) return "";
  const name = match[2]?.trim();
  return name ? `E${match[1]} - ${name}` : `E${match[1]}`;
}

function genericSiteTitle(title: string, hostname: string): boolean {
  return Boolean(title) && tabIsGeneric(title, hostname.replace(/^www\./, ""));
}

function htmlElement(node: Element): HTMLElement | null {
  const view = node.ownerDocument.defaultView;
  if (view?.HTMLElement && node instanceof view.HTMLElement) return node;
  return null;
}

function inSkippedContainer(el: Element): boolean {
  for (const selector of SKIP_SELECTORS) {
    try {
      if (el.closest(selector)) return true;
    } catch { /* this engine rejected one selector */ }
  }
  let node: Element | null = el;
  while (node) {
    if (matchesSkip(node)) return true;
    node = node.parentElement;
  }
  return false;
}

function matchesSkip(el: Element): boolean {
  const id = el.id || "";
  const className = classText(el);
  const idLower = id.toLowerCase();
  const classLower = className.toLowerCase();
  if (id === "onetrust-consent-sdk" || id === "ot-pc-content") return true;
  if (id.startsWith("onetrust") || className.includes("onetrust")) return true;
  if (el.getAttribute("role") === "dialog" || el.getAttribute("aria-modal") === "true") return true;
  if (idLower.includes("cookie") || classLower.includes("cookie") || classLower.includes("consent")) return true;
  return false;
}

function classText(el: Element): string {
  const value = (el as HTMLElement).className;
  return typeof value === "string" ? value : "";
}

function isDisplayNone(el: HTMLElement): boolean {
  const view = el.ownerDocument.defaultView;
  let node: HTMLElement | null = el;
  while (node) {
    const style = view?.getComputedStyle(node);
    if (style?.display === "none") return true;
    node = node.parentElement;
  }
  return false;
}

function isElementVisible(el: HTMLElement): boolean {
  const view = el.ownerDocument.defaultView;
  let node: HTMLElement | null = el;
  while (node) {
    if (node.getAttribute("aria-hidden") === "true") return false;
    const style = view?.getComputedStyle(node);
    if (style) {
      if (style.display === "none" || style.visibility === "hidden") return false;
      const opacity = Number.parseFloat(style.opacity);
      if (Number.isFinite(opacity) && opacity <= 0) return false;
    }
    node = node.parentElement;
  }
  const box = el.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
}

function largestVideo(doc: Document): HTMLVideoElement | null {
  let best: HTMLVideoElement | null = null;
  let area = 0;
  for (const video of doc.querySelectorAll("video")) {
    const box = video.getBoundingClientRect();
    const size = Math.max(box.width * box.height, video.videoWidth * video.videoHeight);
    if (size > area) {
      area = size;
      best = video;
    }
  }
  return best;
}

function readTracks(video: HTMLVideoElement): SiteTrackInfo[] {
  const tracks: SiteTrackInfo[] = [];
  for (const track of video.textTracks) {
    tracks.push({
      language: track.language || "",
      label: track.label || "",
      mode: track.mode,
      cues: track.cues?.length ?? 0,
    });
  }
  return tracks;
}

function playerFrameOrigins(doc: Document): string[] {
  const origins: string[] = [];
  for (const frame of doc.querySelectorAll("iframe")) {
    const src = frame.src;
    if (!src) continue;
    try {
      const url = new URL(src);
      if (url.origin === location.origin) continue;
      const hint = `${url.hostname} ${frame.id} ${frame.className}`.toLowerCase();
      if (/player|video|embed|stream|watch/.test(hint) || frame.getBoundingClientRect().width > 320) {
        origins.push(url.origin);
      }
    } catch { /* ignore bad src */ }
  }
  return [...new Set(origins)].slice(0, 4);
}

function isAdElement(el: HTMLElement): boolean {
  const blob = `${el.id} ${el.className}`;
  return AD_CLASS.test(blob);
}

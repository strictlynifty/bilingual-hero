import { detectTitle, type DetectInput } from "../detect/detect.ts";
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

export function readPage(doc: Document = document): PageRead {
  const video = largestVideo(doc);
  const input = collectInput(doc, video);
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
  const hintedTitle = siteTitleHint(doc, hostname);
  if (hintedTitle) push(pageTexts, hintedTitle);
  let seriesLinkText = "";
  let episodeLabel = "";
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
function siteTitleHint(doc: Document, hostname: string): string {
  const host = hostname.replace(/^www\./, "");
  const selectors = host.endsWith("netflix.com")
    ? ['[data-uia="video-title"]', ".watch-video--player-view h4", ".watch-video h4"]
    : host.endsWith("disneyplus.com")
      ? ['[data-testid="playback-title"]', ".title-field", '[class*="title-field"]']
      : host.endsWith("hulu.com")
        ? [".PlayerMetadata__titleText", '[class*="PlayerMetadata"] [class*="titleText"]', '[class*="MetadataTitle"]']
        : [];
  for (const selector of selectors) {
    let nodes: NodeListOf<Element>;
    try {
      nodes = doc.querySelectorAll(selector);
    } catch {
      continue;
    }
    for (const node of nodes) {
      const el = htmlElement(node);
      if (!el || inSkippedContainer(el) || !isElementVisible(el)) continue;
      const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      if (text && text.length <= 220) return text;
    }
  }
  return "";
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

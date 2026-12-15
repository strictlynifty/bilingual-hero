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

function collectInput(doc: Document, video: HTMLVideoElement | null): DetectInput {
  const pageTexts: string[] = [];
  const push = (value: string | null | undefined) => {
    const text = (value ?? "").replace(/\s+/g, " ").trim();
    if (!text || text.length > 220 || looksLikeAd(text)) return;
    if (!pageTexts.includes(text)) pageTexts.push(text);
  };
  for (const heading of doc.querySelectorAll("h1, h2, h3")) push(heading.textContent);
  if (video) {
    const rect = video.getBoundingClientRect();
    const nodes = doc.querySelectorAll("h1, h2, h3, h4, p, a, span, li, div");
    let seen = 0;
    for (const el of nodes) {
      if (seen++ > 2500) break;
      if (!(el instanceof HTMLElement)) continue;
      if (el.childElementCount > 6) continue;
      if (isAdElement(el)) continue;
      const box = el.getBoundingClientRect();
      if (box.width < 8 || box.height < 8) continue;
      const near = box.bottom >= rect.top - 80 && box.top <= rect.bottom + 260 && box.right >= rect.left - 40 && box.left <= rect.right + 40;
      if (!near) continue;
      push(el.textContent);
    }
  }
  let seriesLinkText = "";
  let episodeLabel = "";
  if (location.hostname.endsWith("crunchyroll.com")) {
    const link = doc.querySelector('a[href*="/series/"]');
    seriesLinkText = link?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    episodeLabel = pageTexts.find((text) => /^(?:E|Ep|Episode|Episodio)\s*\d+/i.test(text)) ?? "";
  }
  return {
    url: location.href,
    tabTitle: doc.title,
    pageTexts: pageTexts.slice(0, 40),
    seriesLinkText,
    episodeLabel,
  };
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

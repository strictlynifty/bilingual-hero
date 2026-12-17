import { looksLikeConsent, tabIsGeneric } from "./detect.ts";

export interface NetflixSnapshot {
  title?: unknown;
  seriesTitle?: unknown;
  season?: unknown;
  episode?: unknown;
}

export interface NetflixPlayerMeta {
  title: string;
  season?: number;
  episode?: number;
}

/**
 * Plain fields from the Netflix player. The series name wins when the
 * current title is the episode name. Consent and site-name strings are dropped.
 */
export function netflixMetaFromSnapshot(raw: NetflixSnapshot | null | undefined): NetflixPlayerMeta | null {
  if (!raw) return null;
  const episode = finite(raw.episode);
  const season = finite(raw.season);
  const series = clean(raw.seriesTitle);
  const current = clean(raw.title);
  const episodic = episode != null || season != null;
  const title = episodic && series ? series : (series || current);
  if (!title || title.length > 180) return null;
  if (looksLikeConsent(title) || tabIsGeneric(title, "netflix.com")) return null;
  return { title, season, episode };
}

function clean(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim();
}

function finite(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

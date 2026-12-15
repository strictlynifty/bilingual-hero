import type { HostResult } from "../shared/types.ts";
import { releaseGroup } from "./languages.ts";

export interface OpenSubtitlesQuota {
  remaining?: number;
  resetTimeUtc?: string;
  allowed?: number;
  username?: string;
}

interface OsFile {
  file_id?: number;
  file_name?: string;
}

interface OsAttributes {
  language?: string;
  download_count?: number;
  hearing_impaired?: boolean;
  machine_translated?: boolean;
  ai_translated?: boolean;
  release?: string;
  url?: string;
  files?: OsFile[];
  feature_details?: {
    season_number?: number;
    episode_number?: number;
    parent_title?: string;
    movie_name?: string;
    title?: string;
  };
}

export function parseOpenSubtitlesSearch(payload: unknown): HostResult[] {
  const data = (payload as { data?: Array<{ attributes?: OsAttributes }> })?.data ?? [];
  const results: HostResult[] = [];
  for (const item of data) {
    const attributes = item.attributes;
    if (!attributes) continue;
    const file = attributes.files?.find((entry) => entry.file_id != null);
    if (!file?.file_id) continue;
    const release = attributes.release ?? file.file_name ?? "";
    results.push({
      key: `os:${file.file_id}`,
      source: "opensubtitles",
      language: attributes.language ?? "",
      release,
      releaseGroup: releaseGroup(release || file.file_name || ""),
      fileName: file.file_name || `${release || "subtitle"}.srt`,
      hearingImpaired: Boolean(attributes.hearing_impaired),
      machineTranslated: Boolean(attributes.machine_translated),
      aiTranslated: Boolean(attributes.ai_translated),
      downloads: attributes.download_count ?? 0,
      pageUrl: attributes.url ?? "https://www.opensubtitles.com",
      fileId: file.file_id,
      season: attributes.feature_details?.season_number,
      episode: attributes.feature_details?.episode_number,
      featureTitle: attributes.feature_details?.parent_title
        || attributes.feature_details?.movie_name
        || attributes.feature_details?.title
        || "",
    });
  }
  return results;
}

export function parseOpenSubtitlesDownload(payload: unknown): {
  link?: string;
  fileName?: string;
  remaining?: number;
  resetTimeUtc?: string;
  message?: string;
} {
  const body = payload as {
    link?: string;
    file_name?: string;
    remaining?: number;
    reset_time_utc?: string;
    message?: string;
  };
  return {
    link: body.link,
    fileName: body.file_name,
    remaining: body.remaining,
    resetTimeUtc: body.reset_time_utc,
    message: body.message,
  };
}

export function parseOpenSubtitlesUser(payload: unknown): OpenSubtitlesQuota {
  const data = (payload as { data?: Record<string, unknown> }).data ?? (payload as Record<string, unknown>);
  return {
    remaining: numberOrUndefined(data.remaining_downloads),
    allowed: numberOrUndefined(data.allowed_downloads),
    username: typeof data.username === "string" ? data.username : undefined,
  };
}

export function parseOpenSubtitlesLogin(payload: unknown): { token?: string; baseUrl?: string; allowed?: number } {
  const body = payload as { token?: string; base_url?: string; user?: { allowed_downloads?: number } };
  return {
    token: body.token,
    baseUrl: body.base_url,
    allowed: body.user?.allowed_downloads,
  };
}

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" ? value : undefined;
}

export function opensubtitlesSearchUrl(query: string, language: string, season?: number, episode?: number): string {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (language) params.set("l", language);
  if (season != null) params.set("season", String(season));
  if (episode != null) params.set("episode", String(episode));
  return `https://www.opensubtitles.com/en/search?${params.toString()}`;
}

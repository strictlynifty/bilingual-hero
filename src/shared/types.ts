export interface Cue {
  start: number;
  end: number;
  /** Plain text plus <i>, <b>, and newlines. Never trusted as HTML. */
  text: string;
  position: "top" | "bottom";
  sign: boolean;
  italic: boolean;
}

export interface SyncState {
  /**
   * Seconds added on top of the mapping. Negative means subtitles appear earlier.
   * With no taps, this is the whole offset. With two taps, this is a small nudge
   * on top of the drift correction (usually 0).
   */
  offset: number;
  tap1?: { video: number; cue: number };
  tap2?: { video: number; cue: number };
}

export interface StyleSettings {
  fontFamily: string;
  /** Percent of the video height. */
  fontSize: number;
  color: string;
  outlineWidth: number;
  outlineColor: string;
  shadow: boolean;
  backgroundOn: boolean;
  backgroundColor: string;
  /** 0 to 1 */
  backgroundOpacity: number;
  /** Percent from the bottom edge of the video. */
  verticalPosition: number;
}

export type HearingPref = "exclude" | "include" | "only";

export interface Settings {
  heard: string;
  read: string;
  fallbacks: string[];
  hearingImpaired: HearingPref;
  hideSigns: boolean;
  useStreamStyle: boolean;
  style: StyleSettings;
  streamStyle: StyleSettings;
  checklistSeen: boolean;
}

export interface TitleParts {
  title: string;
  year?: number;
  season?: number;
  episode?: number;
  episodeName?: string;
  useless: boolean;
  runtimeSeconds?: number;
}

export interface UrlInfo {
  slugTitle?: string;
  numericId?: number;
  season?: number;
  episode?: number;
  kindHint?: "movie" | "episode";
  crunchyroll: boolean;
}

export interface Detection {
  site: "crunchyroll" | "movie";
  hostname: string;
  pageUrl: string;
  kind: "movie" | "episode" | "unknown";
  title: string;
  year?: number;
  season?: number;
  episode?: number;
  episodeName?: string;
  confidence: "high" | "low";
  ask: boolean;
  reasons: string[];
  /** A number from the page address. A hint only, not proof of the title. */
  addressNumber?: number;
  sources: { tab?: string; page?: string; url?: string; series?: string };
}

export interface SiteTrackInfo {
  language: string;
  label: string;
  mode: "disabled" | "hidden" | "showing";
  cues: number;
}

export interface HostResult {
  key: string;
  source: "opensubtitles" | "subdl";
  language: string;
  release: string;
  releaseGroup: string;
  fileName: string;
  hearingImpaired: boolean;
  machineTranslated: boolean;
  aiTranslated: boolean;
  downloads: number;
  pageUrl: string;
  fileId?: number;
  subdlPath?: string;
  season?: number;
  episode?: number;
  /** Show title from the host, used to drop other series from the list. */
  featureTitle?: string;
  /** The host row was already limited to this title. */
  scopedById?: boolean;
}

export interface KeptMeta {
  id: string;
  title: string;
  year?: number;
  season?: number;
  episode?: number;
  language: string;
  source: "opensubtitles" | "subdl" | "file" | "site";
  release: string;
  releaseGroup: string;
  fileName: string;
  format: "srt" | "vtt" | "ass" | "ssa";
  bytes: number;
  createdAt: number;
  label: string;
  translated: boolean;
  originalId?: string;
  hearingImpaired: boolean;
  pageUrl?: string;
  kind: "movie" | "episode";
  /** Host result key, so choosing the same file again does not download it. */
  hostKey?: string;
}

export interface SeriesMemory {
  heard: string;
  read: string;
  host?: "opensubtitles" | "subdl" | "file" | "site";
  releaseGroup?: string;
  sync: SyncState;
  style?: StyleSettings;
  useStreamStyle?: boolean;
  /** Site season → the season number to search, plus an episode offset. */
  seasonMap?: { fromSeason: number; searchSeason: number; episodeOffset: number };
  lastEpisode?: number;
  confirmed?: boolean;
  updatedAt: number;
}

export const EMPTY_SYNC: SyncState = { offset: 0 };

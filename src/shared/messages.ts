import type { Cue, Detection, Settings, StyleSettings, SyncState } from "./types.ts";

export interface ResultView {
  key: string;
  source: "opensubtitles" | "subdl" | "file" | "site";
  language: string;
  release: string;
  fileName: string;
  pageUrl?: string;
  hearingImpaired: boolean;
  aiTranslated: boolean;
  saved?: boolean;
  costLabel?: string;
}

export interface ManualLink {
  name: string;
  url: string;
}

export interface OverlayPayload {
  action: "render" | "site-showing" | "site-overlay" | "confirm" | "need-languages" | "error" | "idle";
  detection?: Detection;
  cues?: Cue[];
  sync?: SyncState;
  style?: StyleSettings;
  hideSigns?: boolean;
  notice?: string;
  /** Shown on the video for a moment, then removed. Not a standing status line. */
  flash?: { id: string; text: string; at: number };
  results?: ResultView[];
  manualLinks?: ManualLink[];
  error?: string;
  originalAvailable?: boolean;
  quotaWarning?: string;
  sourceLabel?: string;
  keptId?: string;
  /** Host result key of the file on screen, when one is loaded. */
  activeKey?: string;
  /** Language the group is reading. Used to match the site's own track. */
  read?: string;
  /** Keep asking the page until the title has settled. Browse pages leave this unset. */
  hold?: boolean;
  /** The chosen file would spend a download. The click must be sent again with confirmation. */
  needsConfirm?: boolean;
  costLabel?: string;
}

export interface QuotaView {
  signedIn: boolean;
  username?: string;
  remaining?: number;
  allowed?: number;
  resetLocal?: string;
  warning?: string;
  subdlReady: boolean;
  opensubtitlesKey: "built-in" | "missing";
}

export interface LibraryItem {
  id: string;
  label: string;
  fileName: string;
  language: string;
  bytes: number;
  createdAt: number;
  translated: boolean;
  source: string;
}

export interface StatusView {
  settings: Settings;
  quota: QuotaView;
  payload?: OverlayPayload;
  libraryBytes: number;
  libraryCount: number;
  tabId?: number;
  pageUrl?: string;
  origin?: string;
  frameOrigins?: string[];
}

export interface ConfirmBody {
  title: string;
  year?: number;
  season?: number;
  episode?: number;
  kind: "movie" | "episode";
  searchSeason?: number;
  episodeOffset?: number;
}

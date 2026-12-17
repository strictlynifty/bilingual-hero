import { mergeFrameWithTop, repairFromTab, topPageStillCurrent, weakDetectedTitle } from "../detect/title-repair.ts";
import { titlesAgree } from "../detect/normalize.ts";
import { isWatchPage, readyToLoad } from "../detect/watch.ts";
import { acquireFirstWorking } from "../hosts/acquire.ts";
import { chooseSubtitleSource } from "../hosts/ladder.ts";
import { languageLabel, trackMatchesRead } from "../hosts/languages.ts";
import { downloadNeedsConfirm, onePerHost, resultMatchesRequest } from "../hosts/match.ts";
import { searchItYourself } from "../hosts/manual-links.ts";
import { rankResults } from "../hosts/rank.ts";
import { episodeIdentity, seriesMemoryKey } from "../detect/detect.ts";
import { formatTitleWithNumbers } from "../detect/episode-label.ts";
import { parseSubtitleBytes } from "../parser/parse-file.ts";
import { pickParsed } from "../parser/pick-file.ts";
import type { SubtitleEncoding } from "../parser/encoding.ts";
import { cuesToSrt, fileExtension, safeFileName } from "../parser/to-srt.ts";
import { browserApi } from "../platform/browser.ts";
import { activeStyle, DEFAULT_STYLE, STREAM_STYLE } from "../shared/defaults.ts";
import { friendlyHostMessage } from "../hosts/host-message.ts";
import { mergeFrameOrigins } from "../shared/origins.ts";
import type { OverlayPayload, QuotaView, ResultView, StatusView } from "../shared/messages.ts";
import type { ConfirmBody } from "../shared/messages.ts";
import { EMPTY_SYNC } from "../shared/types.ts";
import type { Cue, Detection, HostResult, KeptMeta, SeriesMemory, Settings, SiteTrackInfo, SyncState } from "../shared/types.ts";
import { downloadOpenSubtitles, downloadSubdl, HostFailure, loginOpenSubtitles, logoutOpenSubtitles, refreshOpenSubtitlesUser, searchOpenSubtitles, searchSubdl } from "./api.ts";
import { allKept, clearKept, deleteKept, fileId, findKeptForEpisode, findKeptForFile, getKept, keptIdentity, libraryUsage, putKept, savedFileMatch, type KeptRecord } from "./library.ts";
import { getSecrets, getSeries, getSettings, keyState, opensubtitlesAppKey, putSeries, setSecrets, setSettings } from "./store.ts";

interface TabSession {
  frameId?: number;
  hasVideo: boolean;
  payload: OverlayPayload;
  results: HostResult[];
  identity?: string;
  pinned: boolean;
  keptId?: string;
  originalId?: string;
  frameOrigins: string[];
  pageUrl?: string;
  topUrl?: string;
  stableIdentity?: string;
  stableSince?: number;
  topDetection?: Detection;
  /** Tab address the saved top-page detection belongs to. */
  topSeenUrl?: string;
  video?: { playingLong: boolean; tracks: SiteTrackInfo[]; watchLike: boolean };
  /** Title the user confirmed for this tab, held until the watch URL changes. */
  confirmedLock?: { urlKey: string; detection: Detection };
}

const sessions = new Map<number, TabSession>();
const queues = new Map<number, Promise<unknown>>();
const browser = browserApi();
let sessionsReady: Promise<void> | null = null;

function loadSessions(): Promise<void> {
  const pending = sessionsReady ?? browser.storage.local.get("bhSessions").then((stored: { bhSessions?: Record<string, TabSession> }) => {
    const all = stored.bhSessions ?? {};
    for (const [key, value] of Object.entries(all)) {
      const id = Number(key);
      if (Number.isFinite(id) && value && !sessions.has(id)) sessions.set(id, value);
    }
  }).then(() => undefined, () => undefined);
  sessionsReady = pending;
  return pending;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

/** Firefox can debounce. A Chromium service worker often stops before a detached timer runs. */
const debounceSessionSave = typeof browser.runtime.getBrowserInfo === "function";

function queueSave(immediate = false): void {
  if (immediate || !debounceSessionSave) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    void writeSessions();
    return;
  }
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void writeSessions();
  }, 2000);
}

async function writeSessions(): Promise<void> {
  const all: Record<string, TabSession> = {};
  for (const [key, value] of sessions) {
    all[String(key)] = {
      ...value,
      payload: { ...value.payload, cues: undefined },
    };
  }
  try {
    await browser.storage.local.set({ bhSessions: all });
  } catch { /* the session still lives in memory for this page */ }
}

function enqueue<T>(tabId: number, job: () => Promise<T>): Promise<T> {
  const previous = queues.get(tabId) ?? Promise.resolve();
  const run = previous.then(job, job);
  queues.set(tabId, run.then(() => undefined, () => undefined));
  return run;
}

browser.runtime.onMessage.addListener((message: Record<string, unknown>, sender: { url?: string; tab?: { id?: number }; frameId?: number }, sendResponse: (value: unknown) => void) => {
  handleMessage(message, sender).then(sendResponse).catch((error: unknown) => {
    sendResponse({ ok: false, error: error instanceof Error ? error.message : "Something went wrong." });
  });
  return true;
});

browser.commands.onCommand.addListener(async (command: string) => {
  const delta = command === "nudge-earlier" ? -0.1
    : command === "nudge-later" ? 0.1
    : command === "nudge-earlier-notch" ? -0.5
    : command === "nudge-later-notch" ? 0.5
    : 0;
  if (!delta) return;
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id != null) {
    browser.tabs.sendMessage(tab.id, { type: "nudge", delta }).catch(() => undefined);
  }
});

async function handleMessage(message: Record<string, unknown>, sender: { url?: string; tab?: { id?: number; url?: string }; frameId?: number }): Promise<unknown> {
  await loadSessions();
  const extensionPage = (sender.url ?? "").startsWith(browser.runtime.getURL(""));
  const tabId = sender.tab?.id;
  switch (message.type) {
    case "get-status":
      return statusFor(typeof message.tabId === "number" ? message.tabId : tabId);
      case "set-languages": {
        const read = String(message.read ?? "").trim();
        if (!read) return { ok: false, error: "Choose a subtitle language." };
        await setSettings({ read });
        return { ok: true };
      }
      case "set-settings": {
      if (!extensionPage) return { ok: false, error: "Settings can only be changed from the extension." };
      const saved = await setSettings((message.settings ?? {}) as Partial<Settings>);
      const styleTab = typeof message.tabId === "number" ? message.tabId : undefined;
      applyLiveStyle(styleTab, saved);
      return statusFor(styleTab);
    }
    case "login":
      if (!extensionPage) return { ok: false, error: "Sign-in is only available from the Options page." };
      await loginOpenSubtitles(String(message.username ?? ""), String(message.password ?? ""));
      return { ok: true, quota: await quotaView() };
    case "logout":
      if (!extensionPage) return { ok: false };
      await logoutOpenSubtitles();
      return { ok: true, quota: await quotaView() };
    case "set-secrets": {
      if (!extensionPage) return { ok: false, error: "Keys can only be saved from the Options page." };
      const patch: Record<string, string> = {};
      const clear = new Set(Array.isArray(message.clear) ? message.clear : []);
      if (clear.has("subdl")) patch.subdlKey = "";
      else if (typeof message.subdlKey === "string" && message.subdlKey.trim()) patch.subdlKey = message.subdlKey.trim();
      await setSecrets(patch);
      return { ok: true, quota: await quotaView() };
    }
    case "refresh-quota":
      await refreshOpenSubtitlesUser().catch(() => undefined);
      return quotaView();
    case "page-update":
      if (tabId == null) return { action: "idle" };
      return enqueue(tabId, () => handlePage(tabId, sender.frameId ?? 0, message, sender.tab?.url || ""));
    case "confirm": {
      const id = targetTab(message, tabId);
      if (id == null) return { action: "idle" };
      return confirmDetection(id, message.body as ConfirmBody);
    }
    case "pick":
      return pickResult(targetTab(message, tabId), String(message.key ?? ""), message.confirmed === true);
    case "undo":
      return undo(targetTab(message, tabId));
    case "set-sync":
      return persistSync(targetTab(message, tabId), message.sync as SyncState);
    case "use-original":
      return useOriginal(targetTab(message, tabId));
    case "import-file":
      return importFile(targetTab(message, tabId), message);
    case "save":
      return saveCurrent(targetTab(message, tabId), message.which === "original" ? "original" : "srt");
    case "library":
      return libraryList();
    case "library-delete":
      await deleteKept(String(message.id ?? ""));
      return libraryList();
    case "library-clear":
      if (!extensionPage) return { ok: false };
      await clearKept();
      return libraryList();
    case "rescan": {
      const id = targetTab(message, tabId);
      if (id == null) return { ok: false };
      browser.tabs.sendMessage(id, { type: "rescan" }).catch(() => undefined);
      return { ok: true };
    }
    case "inject":
      if (!extensionPage) return { ok: false };
      return injectTab(Number(message.tabId));
    case "netflix-meta":
      if (tabId == null) return null;
      return readNetflixMeta(tabId, sender.frameId);
    case "reset-lift": {
      const id = targetTab(message, tabId);
      const settings = await getSettings();
      const verticalPosition = settings.useStreamStyle ? STREAM_STYLE.verticalPosition : DEFAULT_STYLE.verticalPosition;
      const saved = await setSettings(settings.useStreamStyle
        ? { streamStyle: { ...settings.streamStyle, verticalPosition } }
        : { style: { ...settings.style, verticalPosition } });
      if (id != null) applyLiveStyle(id, saved);
      return { ok: true, verticalPosition };
    }
    default:
      return { ok: false, error: "Unknown request." };
  }
}

function targetTab(message: Record<string, unknown>, senderTab?: number): number | undefined {
  if (typeof message.tabId === "number") return message.tabId;
  return senderTab;
}

async function handlePage(tabId: number, frameId: number, message: Record<string, unknown>, tabUrl = ""): Promise<OverlayPayload> {
  let detection = message.detection as Detection;
  let tabTitle = "";
  try {
    const tab = await browser.tabs.get(tabId);
    tabUrl = tab.url || tabUrl;
    tabTitle = tab.title || "";
  } catch { /* use the address the caller already has */ }
  const tracks = (message.tracks as SiteTrackInfo[]) ?? [];
  const hasVideo = Boolean(message.hasVideo);
  const frameOrigins = (message.frameOrigins as string[]) ?? [];
  const watchLike = message.watchLike === true;
  const playingLong = message.playingLong === true;
  const large = hasVideo && watchLike;
  if (!large) {
    if (frameId === 0) await keepTopPage(tabId, detection, tabUrl, frameOrigins);
    return { action: "idle", notice: "" };
  }
  const previous = sessions.get(tabId);
  if (previous) previous.video = { playingLong, tracks, watchLike: true };
  detection = mergeFrameWithTop(detection, topPageStillCurrent(previous?.topDetection, previous?.topSeenUrl, tabUrl));
  if (tabUrl) detection = repairFromTab(detection, tabUrl, tabTitle);
  detection = applyConfirmedLock(previous, detection, tabUrl || detection?.pageUrl || "");
  if (!isWatchPage(tabUrl || detection?.pageUrl || "", { large: true, playingLong })) {
    if (previous?.hasVideo && previous.topUrl === tabUrl && previous.payload?.action !== "idle") return previous.payload;
    return storePayload(tabId, frameId, hasVideo, frameOrigins, tabUrl || detection?.pageUrl, {
      action: "idle",
      detection,
      notice: "",
      results: [],
    }, [], false, undefined, undefined, undefined, tabUrl);
  }
  const settings = await getSettings();
  let det = await trustSeries(detection);
  const memory = await getSeries(seriesMemoryKey(det));
  const sync = memory?.sync ?? EMPTY_SYNC;
  const style = activeStyle(settings, memory?.style, memory?.useStreamStyle);
  const base: Omit<OverlayPayload, "action"> = {
    detection: det,
    sync,
    style,
    hideSigns: settings.hideSigns,
    read: settings.read,
    manualLinks: det.title ? searchItYourself(queryFor(det), settings.read || "en", det.season, det.episode) : [],
  };

  if (!settings.read) {
    return storePayload(tabId, frameId, hasVideo, frameOrigins, det.pageUrl, {
      ...base,
      action: "need-languages",
      notice: "Choose the subtitle language.",
    }, [], false);
  }

  if (message.force !== true && loadedSubtitlesHold(previous, det, tabUrl || det.pageUrl || "")) {
    return previous!.payload;
  }

  if (det.ask || !det.title) {
    return storePayload(tabId, frameId, hasVideo, frameOrigins, det.pageUrl, {
      ...base,
      action: "confirm",
      notice: det.reasons[0] || "Is this the right title?",
    }, previous?.results ?? [], false);
  }

  const identity = episodeIdentity(det, settings.read);
  if (previous?.identity === identity && previous.payload?.action === "render" && previous.payload.cues && !message.force) {
    return previous.payload;
  }
  const stableIdentity = previous?.stableIdentity === identity ? identity : identity;
  const stableSince = previous?.stableIdentity === identity ? (previous.stableSince ?? Date.now()) : Date.now();
  const settled = readyToLoad({
    force: message.force === true,
    ask: false,
    confidence: det.confidence,
    identity,
    stableIdentity: previous?.stableIdentity,
    stableSince: previous?.stableSince,
    now: Date.now(),
    playingLong,
  });
  if (!settled) {
    const payload = storePayload(tabId, frameId, hasVideo, frameOrigins, det.pageUrl, {
      ...base,
      action: "idle",
      notice: "",
      hold: true,
    }, [], false, identity);
    const session = sessions.get(tabId);
    if (session) {
      session.stableIdentity = stableIdentity;
      session.stableSince = stableSince;
      session.topUrl = tabUrl;
      session.payload = payload;
    }
    return payload;
  }

  const siteMatch = tracks.some((track) => trackMatchesRead(track.language, settings.read));
  const showing = tracks.some((track) => trackMatchesRead(track.language, settings.read) && track.mode === "showing");
  const kept = await findKeptForEpisode(det, settings.read);
  const step = chooseSubtitleSource({
    siteTrackMatches: siteMatch,
    siteTrackAlreadyShowing: showing,
    hasKept: Boolean(kept),
  });
  const quota = await quotaView();

  if (step === "site-showing") {
    return storePayload(tabId, frameId, hasVideo, frameOrigins, det.pageUrl, {
      ...base,
      action: "site-showing",
      sourceLabel: "Site player",
      notice: "",
      flash: { id: `site-show:${identity}`, text: `Using the site's ${languageLabel(settings.read)} subtitles.`, at: Date.now() },
      quotaWarning: quota.warning,
    }, [], false, identity);
  }
  if (step === "site-overlay") {
    return storePayload(tabId, frameId, hasVideo, frameOrigins, det.pageUrl, {
      ...base,
      action: "site-overlay",
      sourceLabel: "Site track",
      notice: "",
      flash: { id: `site-overlay:${identity}`, text: `Using the site's ${languageLabel(settings.read)} track.`, at: Date.now() },
      quotaWarning: quota.warning,
    }, [], false, identity);
  }
  if (step === "kept" && kept) {
    return renderKept(tabId, frameId, hasVideo, frameOrigins, det, settings, base, kept, false);
  }

  return searchAndLoad(tabId, frameId, hasVideo, frameOrigins, det, settings, memory, base);
}

async function trustSeries(detection: Detection): Promise<Detection> {
  if (!detection.title) return detection;
  const memory = await getSeries(seriesMemoryKey(detection));
  if (!memory?.confirmed) return detection;
  if (!detection.ask) return detection;
  return {
    ...detection,
    ask: false,
    confidence: "high",
    season: detection.season ?? memory.seasonMap?.fromSeason,
    reasons: [...detection.reasons, "Using the title you already confirmed for this series."],
  };
}

async function searchAndLoad(
  tabId: number,
  frameId: number,
  hasVideo: boolean,
  frameOrigins: string[],
  det: Detection,
  settings: Settings,
  memory: SeriesMemory | null,
  base: Omit<OverlayPayload, "action">,
): Promise<OverlayPayload> {
  const searchAs = mappedNumbers(det, memory);
  const trusted = det;
  const secrets = await getSecrets();
  const query = {
    title: trusted.title,
    year: trusted.year,
    season: searchAs.season,
    episode: searchAs.episode,
    kind: trusted.kind,
    read: settings.read,
    fallbacks: settings.fallbacks,
    hearingImpaired: settings.hearingImpaired,
  };
  const subdlKey = secrets.subdlKey?.trim() ?? "";
  const jobs: Array<Promise<HostResult[]>> = [searchOpenSubtitles(query)];
  // A missing SubDL key is not a search failure. Options already says the key is unset.
  if (subdlKey) jobs.push(searchSubdl(query));
  const settled = await Promise.allSettled(jobs);
  const results: HostResult[] = [];
  const problems: string[] = [];
  for (const item of settled) {
    if (item.status === "fulfilled") {
      const rows = subdlKey ? item.value : item.value.filter((row) => row.source !== "subdl");
      results.push(...rows);
    } else {
      const message = friendlyHostMessage(item.reason instanceof Error ? item.reason.message : "Search failed.");
      if (subdlKeyError(message) && !subdlKey) continue;
      problems.push(message);
    }
  }
  const filterAs = { ...det, season: searchAs.season, episode: searchAs.episode };
  const ranked = rankResults(results.filter((result) => resultMatchesRequest(result, filterAs)), {
    read: settings.read,
    fallbacks: settings.fallbacks,
    releaseGroup: memory?.releaseGroup,
    hearingImpaired: settings.hearingImpaired,
    opensubtitlesRemaining: secrets.osRemaining,
  });
  const quota = await quotaView();
  const ordered = (quota.remaining != null && quota.remaining <= 2)
    ? [...ranked].sort((a, b) => Number(a.source !== "subdl") - Number(b.source !== "subdl"))
    : ranked;
  if (ordered.length === 0) {
    const subdlNoise = /add your free subdl key in options/i;
    const error = problems.find((item) => subdlKey || !subdlNoise.test(item))
      || "No subtitles matched. Try another language, load a file, or use Search it yourself.";
    return storePayload(tabId, frameId, hasVideo, frameOrigins, det.pageUrl, {
      ...base,
      detection: trusted,
      action: "error",
      error,
      results: [],
      quotaWarning: quota.warning,
    }, [], false, episodeIdentity(trusted, settings.read));
  }
  const loaded: { row: KeptRecord | null } = { row: null };
  const acquired = await acquireFirstWorking(onePerHost(ordered), async (result) => {
    try {
      const already = await findKeptForFile(result, settings.read);
      if (already) {
        loaded.row = already;
        return { ok: true };
      }
      loaded.row = await downloadResult(result, trusted, settings);
      return { ok: true };
    } catch (error) {
      const failure = error instanceof HostFailure ? error : new HostFailure(error instanceof Error ? error.message : "Download failed.");
      return { ok: false, quotaExhausted: failure.quotaExhausted, reason: failure.message };
    }
  });
  if (!("result" in acquired)) {
    return storePayload(tabId, frameId, hasVideo, frameOrigins, det.pageUrl, {
      ...base,
      detection: trusted,
      action: "error",
      error: acquired.error,
      results: await annotateResults(ordered, quota.remaining),
      quotaWarning: quota.warning,
      notice: "Other results are listed. Each one links to its page on the host.",
    }, ordered, false, episodeIdentity(trusted, settings.read));
  }
  if (!loaded.row) {
    return storePayload(tabId, frameId, hasVideo, frameOrigins, det.pageUrl, {
      ...base,
      action: "error",
      error: "The file downloaded but could not be read.",
      results: await annotateResults(ordered, quota.remaining),
    }, ordered, false);
  }
  const views = await annotateResults(ordered, quota.remaining);
  const payload = await renderKept(tabId, frameId, hasVideo, frameOrigins, trusted, settings, {
    ...base,
    detection: trusted,
    results: views,
    quotaWarning: (await quotaView()).warning,
    notice: "",
    flash: {
      id: `load:${loaded.row.id}`,
      text: `${languageLabel(settings.read)} subtitles loaded for ${episodeLabel(trusted)}.`,
      at: Date.now(),
    },
  }, loaded.row, false);
  payload.results = views;
  const session = sessions.get(tabId);
  if (session) session.results = ordered;
  await rememberChoice(trusted, settings, loaded.row);
  return payload;
}

async function downloadResult(result: HostResult, detection: Detection, settings: Settings): Promise<KeptRecord> {
  const downloaded = result.source === "opensubtitles" && result.fileId != null
    ? await downloadOpenSubtitles(result.fileId)
    : await downloadSubdl(result.subdlPath || "");
  const parsed = await parseSubtitleBytes(downloaded.bytes, downloaded.fileName || result.fileName);
  if (!parsed.ok) throw new HostFailure(parsed.reason);
  const file = pickParsed(parsed.files, detection.episode, detection.season);
  return saveRecord({
    detection,
    settings,
    cues: file.cues,
    original: toArrayBuffer(downloaded.bytes),
    fileName: downloaded.fileName || file.name,
    format: file.format,
    source: result.source,
    release: result.release,
    releaseGroup: result.releaseGroup,
    language: settings.read,
    hearingImpaired: result.hearingImpaired,
    pageUrl: result.pageUrl,
    translated: false,
    label: result.release || file.name,
    hostKey: result.key,
  });
}

async function renderKept(
  tabId: number,
  frameId: number,
  hasVideo: boolean,
  frameOrigins: string[],
  det: Detection,
  settings: Settings,
  base: Omit<OverlayPayload, "action">,
  kept: KeptRecord,
  pinned: boolean,
): Promise<OverlayPayload> {
  const original = kept.originalId ? await getKept(kept.originalId) : null;
  return storePayload(tabId, frameId, hasVideo, frameOrigins, det.pageUrl, {
    ...base,
    action: "render",
    cues: kept.cues,
    keptId: kept.id,
    activeKey: kept.hostKey,
    originalAvailable: Boolean(kept.translated && original),
    sourceLabel: sourceLabel(kept),
    notice: "",
    flash: base.flash ?? (base.notice
      ? { id: `note:${kept.id}:${base.notice}`, text: base.notice, at: Date.now() }
      : { id: `load:${kept.id}`, text: `${languageLabel(settings.read)} subtitles loaded for ${episodeLabel(det)}.`, at: Date.now() }),
    quotaWarning: base.quotaWarning ?? (await quotaView()).warning,
  }, sessions.get(tabId)?.results ?? [], pinned, episodeIdentity(det, settings.read), kept.id, kept.originalId);
}

async function confirmDetection(tabId: number, body: ConfirmBody): Promise<OverlayPayload> {
  const session = sessions.get(tabId);
  const current = session?.payload.detection;
  if (!session || !current) return { action: "error", error: "Nothing is detected on this tab yet." };
  const det: Detection = {
    ...current,
    title: body.title.trim() || current.title,
    year: body.year,
    season: body.season,
    episode: body.episode,
    kind: body.kind,
    ask: false,
    confidence: "high",
  };
  const settings = await getSettings();
  const previous = await getSeries(seriesMemoryKey(det));
  const seasonMap = body.searchSeason != null && body.season != null
    ? { fromSeason: body.season, searchSeason: body.searchSeason, episodeOffset: body.episodeOffset ?? 0 }
    : previous?.seasonMap;
  await putSeries(seriesMemoryKey(det), {
    heard: settings.heard,
    read: settings.read,
    sync: previous?.sync ?? EMPTY_SYNC,
    style: previous?.style,
    releaseGroup: previous?.releaseGroup,
    seasonMap,
    confirmed: true,
    updatedAt: Date.now(),
  });
  session.confirmedLock = {
    urlKey: normalizeWatchUrl(session.topUrl || session.pageUrl || current.pageUrl || ""),
    detection: det,
  };
  return handlePage(tabId, session?.frameId ?? 0, {
    detection: det,
    tracks: [],
    hasVideo: true,
    watchLike: true,
    playingLong: true,
    frameOrigins: session?.frameOrigins ?? [],
    force: true,
  });
}

async function pickResult(tabId: number | undefined, key: string, confirmed = false): Promise<OverlayPayload> {
  if (tabId == null) return { action: "error", error: "No tab." };
  const session = sessions.get(tabId);
  const det = session?.payload.detection;
  const settings = await getSettings();
  if (!det || !session) return { action: "error", error: "Detect a title first." };
  const result = session.results.find((item) => item.key === key);
  if (!result) return { action: "error", error: "That result is no longer in the list." };
  const previousKept = session.keptId;
  const already = await findKeptForFile(result, settings.read);
  const quota = await quotaView();
  if (downloadNeedsConfirm({
    saved: Boolean(already),
    source: result.source,
    remaining: quota.remaining,
    signedIn: quota.signedIn,
    confirmed,
  })) {
    const label = quota.remaining == null
      ? "Uses 1 OpenSubtitles download. Sign in on the Options page, or choose it again to continue."
      : `Uses 1 of ${quota.remaining} OpenSubtitles download${quota.remaining === 1 ? "" : "s"}.`;
    return { ...session.payload, needsConfirm: true, costLabel: label };
  }
  try {
    const kept = already ?? await downloadResult(result, det, settings);
    const views = await annotateResults(session.results, (await quotaView()).remaining);
    const payload = await renderKept(tabId, session.frameId ?? 0, session.hasVideo, session.frameOrigins, det, settings, {
      ...session.payload,
      notice: "",
      flash: {
        id: `pick:${kept.id}`,
        text: `${languageLabel(settings.read)} subtitles loaded for ${episodeLabel(det)}.`,
        at: Date.now(),
      },
      results: views,
    }, kept, true);
    if (previousKept) session.originalId = previousKept;
    await rememberChoice(det, settings, kept);
    push(tabId, payload);
    return payload;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Download failed.";
    const views = await annotateResults(session.results, (await quotaView()).remaining);
    const payload: OverlayPayload = { ...session.payload, action: "error", error: message, results: views };
    return payload;
  }
}

async function undo(tabId: number | undefined): Promise<OverlayPayload> {
  if (tabId == null) return { action: "idle" };
  const session = sessions.get(tabId);
  if (!session?.originalId) return session?.payload ?? { action: "idle" };
  const kept = await getKept(session.originalId);
  const det = session.payload.detection;
  const settings = await getSettings();
  if (!kept || !det) return session.payload;
  const views = await annotateResults(session.results, (await quotaView()).remaining);
  const payload = await renderKept(tabId, session.frameId ?? 0, session.hasVideo, session.frameOrigins, det, settings, {
    ...session.payload,
    notice: "",
    flash: { id: `undo:${kept.id}`, text: "Restored the previous subtitles.", at: Date.now() },
    results: views,
  }, kept, true);
  push(tabId, payload);
  return payload;
}

async function useOriginal(tabId: number | undefined): Promise<OverlayPayload> {
  if (tabId == null) return { action: "idle" };
  const session = sessions.get(tabId);
  const current = session?.keptId ? await getKept(session.keptId) : null;
  if (!current?.originalId) return session?.payload ?? { action: "error", error: "There is no original file to switch back to." };
  session!.originalId = current.originalId;
  return undo(tabId);
}

async function persistSync(tabId: number | undefined, sync: SyncState): Promise<{ ok: boolean }> {
  if (tabId == null || !sync) return { ok: false };
  const session = sessions.get(tabId);
  const det = session?.payload.detection;
  if (!det?.title) return { ok: false };
  const settings = await getSettings();
  const key = seriesMemoryKey(det);
  const previous = await getSeries(key);
  await putSeries(key, {
    heard: settings.heard,
    read: settings.read,
    sync,
    style: previous?.style,
    releaseGroup: previous?.releaseGroup,
    seasonMap: previous?.seasonMap,
    confirmed: previous?.confirmed ?? true,
    host: previous?.host,
    updatedAt: Date.now(),
  });
  if (session) {
    session.payload = { ...session.payload, sync };
    push(tabId, session.payload);
  }
  return { ok: true };
}

async function importFile(tabId: number | undefined, message: Record<string, unknown>): Promise<OverlayPayload> {
  if (tabId == null) return { action: "error", error: "Open a watch page first." };
  const session = sessions.get(tabId);
  const det = session?.payload.detection;
  const settings = await getSettings();
  if (!det?.title) return { action: "error", error: "Confirm the title before loading a file." };
  if (!settings.read) return { action: "need-languages", notice: "Choose the language you read first." };
  const bytes = toBytes(message.bytes);
  const parsed = await parseSubtitleBytes(bytes, String(message.fileName ?? "subtitles.srt"), message.encoding as SubtitleEncoding | undefined);
  if (!parsed.ok) return { action: "error", error: parsed.reason, detection: det };
  const file = pickParsed(parsed.files, det.episode, det.season);
  const translated = Boolean(message.translated);
  const current = session?.keptId ? await getKept(session.keptId) : null;
  const kept = await saveRecord({
    detection: det,
    settings,
    cues: file.cues,
    original: toArrayBuffer(bytes),
    fileName: String(message.fileName ?? file.name),
    format: file.format,
    source: "file",
    release: String(message.fileName ?? file.name),
    releaseGroup: "",
    language: settings.read,
    hearingImpaired: false,
    translated,
    originalId: translated ? current?.id : undefined,
    label: String(message.fileName ?? file.name),
  });
  const payload = await renderKept(tabId, session?.frameId ?? 0, session?.hasVideo ?? false, session?.frameOrigins ?? [], det, settings, {
    ...(session?.payload ?? {}),
    detection: det,
    notice: translated
      ? `Loaded ${kept.fileName}. One tap switches back to the original.`
      : `Loaded ${kept.fileName}.`,
    manualLinks: searchItYourself(queryFor(det), settings.read, det.season, det.episode),
  }, kept, true);
  push(tabId, payload);
  return payload;
}

async function saveCurrent(tabId: number | undefined, which: "original" | "srt"): Promise<{ ok: boolean; error?: string }> {
  if (tabId == null) return { ok: false, error: "No tab." };
  const session = sessions.get(tabId);
  const det = session?.payload.detection;
  const kept = session?.keptId ? await getKept(session.keptId) : null;
  const settings = await getSettings();
  if (!det) return { ok: false, error: "Nothing is loaded." };
  if (which === "original") {
    if (!kept?.original) return { ok: false, error: "The site's track has no file to save. Use Save as .srt." };
    const ext = fileExtension(kept.fileName, kept.format);
    await downloadBlob(new Uint8Array(kept.original), safeFileName(det.title, det.season, det.episode, kept.language, ext));
    return { ok: true };
  }
  const cues = kept?.cues ?? session?.payload.cues;
  if (!cues?.length) return { ok: false, error: "There are no subtitle lines to save." };
  const text = cuesToSrt(cues, settings.hideSigns);
  await downloadBlob(new TextEncoder().encode(text), safeFileName(det.title, det.season, det.episode, settings.read || "sub", "srt"));
  return { ok: true };
}

async function rememberChoice(det: Detection, settings: Settings, kept: KeptRecord): Promise<void> {
  const key = seriesMemoryKey(det);
  const previous = await getSeries(key);
  await putSeries(key, {
    heard: settings.heard,
    read: settings.read,
    host: kept.source === "site" ? "file" : kept.source,
    releaseGroup: kept.releaseGroup || previous?.releaseGroup,
    sync: previous?.sync ?? EMPTY_SYNC,
    style: previous?.style,
    seasonMap: previous?.seasonMap,
    lastEpisode: det.episode,
    confirmed: true,
    updatedAt: Date.now(),
  });
}

function normalizeWatchUrl(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  try {
    const url = new URL(value);
    url.hash = "";
    url.search = "";
    let path = url.pathname;
    if (path.length > 1) path = path.replace(/\/+$/, "");
    return `${url.origin}${path}`;
  } catch {
    return value.replace(/[#?].*$/, "").replace(/\/+$/, "");
  }
}

function sameWatch(left: string, right: string): boolean {
  const a = normalizeWatchUrl(left);
  const b = normalizeWatchUrl(right);
  if (!a || !b) return false;
  return a === b;
}

/** Keep a confirmed title until the tab opens a different watch page. */
function applyConfirmedLock(previous: TabSession | undefined, detection: Detection, tabUrl: string): Detection {
  if (!previous) return detection;
  const lock = previous.confirmedLock;
  if (!lock?.urlKey) return detection;
  const current = normalizeWatchUrl(tabUrl || detection.pageUrl || "");
  if (!current) return detection;
  if (current !== lock.urlKey) {
    previous.confirmedLock = undefined;
    return detection;
  }
  return {
    ...lock.detection,
    hostname: lock.detection.hostname || detection.hostname,
    pageUrl: tabUrl || detection.pageUrl || lock.detection.pageUrl,
    ask: false,
    confidence: "high",
  };
}

/** A rescan that is not a confirmed match must not clear subtitles already on screen. */
function loadedSubtitlesHold(previous: TabSession | undefined, det: Detection, tabUrl: string): boolean {
  if (!previous || previous.payload.action !== "render") return false;
  if ((previous.payload.cues?.length ?? 0) === 0 && !previous.keptId) return false;
  const prevUrl = previous.pageUrl || previous.payload.detection?.pageUrl || previous.confirmedLock?.urlKey || "";
  if (!sameWatch(prevUrl, tabUrl || det.pageUrl || "")) return false;
  const prevTitle = previous.payload.detection?.title ?? "";
  const nextTitle = det.title ?? "";
  const different = !nextTitle || !titlesAgree(prevTitle, nextTitle);
  const unconfirmed = !nextTitle || det.ask || det.confidence !== "high";
  return different && unconfirmed;
}

function subdlKeyError(text: string | undefined): boolean {
  return /add your free subdl key in options/i.test(text ?? "");
}

function shouldKeepRendered(previous: TabSession | undefined, next: OverlayPayload, pageUrl?: string): boolean {
  if (!previous || previous.payload.action !== "render") return false;
  if ((previous.payload.cues?.length ?? 0) === 0 && !previous.keptId) return false;
  const prevUrl = previous.pageUrl || previous.payload.detection?.pageUrl || "";
  const nextUrl = pageUrl || next.detection?.pageUrl || "";
  if (!sameWatch(prevUrl, nextUrl)) return false;
  if (next.action === "render" && ((next.cues?.length ?? 0) > 0 || next.keptId)) return false;
  if (next.action === "error" && subdlKeyError(next.error)) return true;
  const prevTitle = previous.payload.detection?.title ?? "";
  const nextTitle = next.detection?.title ?? "";
  const different = !nextTitle || !titlesAgree(prevTitle, nextTitle);
  const unconfirmed = !next.detection || next.detection.ask || next.detection.confidence !== "high" || !nextTitle;
  const emptyResults = (next.results?.length ?? 0) === 0;
  const wipes = next.action === "error" || (next.action !== "render" && emptyResults);
  return different && unconfirmed && wipes;
}

function storePayload(
  tabId: number,
  frameId: number,
  hasVideo: boolean,
  frameOrigins: string[],
  pageUrl: string | undefined,
  payload: OverlayPayload,
  results: HostResult[],
  pinned: boolean,
  identity?: string,
  keptId?: string,
  originalId?: string,
  topUrl?: string,
): OverlayPayload {
  const previous = sessions.get(tabId);
  if (shouldKeepRendered(previous, payload, pageUrl)) return previous!.payload;
  sessions.set(tabId, {
    frameId,
    hasVideo,
    payload,
    results: payload.action === "idle" ? [] : (results.length ? results : previous?.results ?? []),
    identity: identity ?? previous?.identity,
    pinned,
    keptId: keptId ?? previous?.keptId,
    originalId: originalId ?? previous?.originalId,
    frameOrigins: mergeFrameOrigins(previous?.frameOrigins, frameOrigins),
    pageUrl,
    topUrl: topUrl || previous?.topUrl,
    stableIdentity: previous?.stableIdentity,
    stableSince: previous?.stableSince,
    topDetection: previous?.topDetection,
    topSeenUrl: previous?.topSeenUrl,
    video: previous?.video,
    confirmedLock: previous?.confirmedLock,
  });
  queueSave(payload.action !== "idle");
  return payload;
}

async function keepTopPage(tabId: number, detection: Detection, tabUrl: string, frameOrigins: string[]): Promise<void> {
  let session = sessions.get(tabId);
  if (!session) {
    session = {
      hasVideo: false,
      payload: { action: "idle", notice: "" },
      results: [],
      pinned: false,
      frameOrigins: mergeFrameOrigins(undefined, frameOrigins),
      topUrl: tabUrl,
    };
    sessions.set(tabId, session);
  }
  session.frameOrigins = mergeFrameOrigins(session.frameOrigins, frameOrigins);
  session.topDetection = { ...detection, pageUrl: detection.pageUrl || tabUrl };
  session.topSeenUrl = tabUrl;
  session.topUrl = tabUrl;
  queueSave(false);
  const current = session.payload.detection;
  if (!session.hasVideo || session.frameId == null || !current || session.topUrl !== tabUrl) return;
  const merged = mergeFrameWithTop(current, detection);
  const improved = weakDetectedTitle(current.title) && !weakDetectedTitle(merged.title)
    || current.episode == null && merged.episode != null
    || current.season == null && merged.season != null;
  if (!improved) return;
  const payload = await handlePage(tabId, session.frameId, {
    detection: current,
    tracks: session.video?.tracks ?? [],
    hasVideo: true,
    watchLike: true,
    playingLong: session.video?.playingLong ?? false,
    frameOrigins: session.frameOrigins,
    force: true,
  }, tabUrl);
  if (payload.action !== "idle" || payload.hold) push(tabId, payload, session.frameId);
}

function applyLiveStyle(tabId: number | undefined, settings: Settings): void {
  if (tabId == null) return;
  const session = sessions.get(tabId);
  if (!session || session.payload.action === "idle") return;
  const style = settings.useStreamStyle ? settings.streamStyle : settings.style;
  session.payload = { ...session.payload, style };
  push(tabId, session.payload, session.frameId);
  queueSave(true);
}

function push(tabId: number, payload: OverlayPayload, frameId?: number): void {
  const extra = frameId != null ? { frameId } : undefined;
  browser.tabs.sendMessage(tabId, { type: "apply", payload }, extra).catch(() => undefined);
}

async function saveRecord(input: {
  detection: Detection;
  settings: Settings;
  cues: Cue[];
  original: ArrayBuffer;
  fileName: string;
  format: KeptRecord["format"];
  source: KeptRecord["source"];
  release: string;
  releaseGroup: string;
  language: string;
  hearingImpaired: boolean;
  pageUrl?: string;
  translated: boolean;
  originalId?: string;
  label: string;
  hostKey?: string;
}): Promise<KeptRecord> {
  const identity = keptIdentity(input.detection, input.language);
  const id = await fileId(input.original, `${identity}:${input.translated ? "t" : "o"}:${input.fileName}`);
  const record: KeptRecord = {
    id,
    identity,
    title: input.detection.title,
    year: input.detection.year,
    season: input.detection.season,
    episode: input.detection.episode,
    language: input.language,
    source: input.source,
    release: input.release,
    releaseGroup: input.releaseGroup,
    fileName: input.fileName,
    format: input.format,
    bytes: input.original.byteLength,
    createdAt: Date.now(),
    label: input.label,
    translated: input.translated,
    originalId: input.originalId,
    hearingImpaired: input.hearingImpaired,
    pageUrl: input.pageUrl,
    kind: input.detection.kind === "episode" ? "episode" : "movie",
    hostKey: input.hostKey,
    cues: input.cues,
    original: input.original,
  };
  await putKept(record);
  return record;
}

async function statusFor(tabId?: number): Promise<StatusView> {
  const settings = await getSettings();
  const usage = await libraryUsage();
  let session = tabId != null ? sessions.get(tabId) : undefined;
  let pageUrl = session?.pageUrl;
  let origin = "";
  if (tabId != null) {
    try {
      const tab = await browser.tabs.get(tabId);
      if (session?.topUrl && tab.url && session.topUrl !== tab.url) session = undefined;
      pageUrl = session?.pageUrl || tab.url;
      if (tab.url) origin = new URL(tab.url).origin;
    } catch { /* tab may have closed */ }
  }
  return {
    settings,
    quota: await quotaView(),
    payload: session?.payload,
    libraryBytes: usage.bytes,
    libraryCount: usage.count,
    tabId,
    pageUrl,
    origin,
    frameOrigins: session?.frameOrigins ?? [],
  };
}

async function quotaView(): Promise<QuotaView> {
  const secrets = await getSecrets();
  const appKey = await opensubtitlesAppKey();
  let resetLocal = "";
  if (secrets.osResetUtc) {
    const date = new Date(secrets.osResetUtc);
    if (!Number.isNaN(date.getTime())) resetLocal = date.toLocaleString();
  }
  const remaining = secrets.osRemaining;
  const warning = remaining != null && remaining <= 2
    ? `OpenSubtitles has ${remaining} download${remaining === 1 ? "" : "s"} left${resetLocal ? `. Resets ${resetLocal}.` : "."}`
    : undefined;
  return {
    signedIn: Boolean(secrets.osToken),
    username: secrets.osUsername,
    remaining,
    allowed: secrets.osAllowed,
    resetLocal: resetLocal || undefined,
    warning,
    subdlReady: Boolean(secrets.subdlKey),
    opensubtitlesKey: keyState(appKey),
  };
}

async function libraryList(): Promise<{ items: KeptMeta[]; bytes: number; count: number }> {
  const rows = await allKept();
  const items = rows
    .map(({ cues: _cues, original: _original, identity: _identity, ...meta }) => meta)
    .sort((a, b) => b.createdAt - a.createdAt);
  const usage = await libraryUsage();
  return { items, ...usage };
}

async function injectTab(tabId: number): Promise<{ ok: boolean; error?: string }> {
  if (!Number.isFinite(tabId)) return { ok: false, error: "No tab." };
  try {
    await browser.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ["content.js"],
    });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Couldn't run on this page." };
  }
}

async function downloadBlob(bytes: Uint8Array, filename: string): Promise<void> {
  // Chromium service workers have no URL.createObjectURL. A data URL still downloads.
  if (typeof URL.createObjectURL !== "function") {
    await browser.downloads.download({
      url: bytesToDataUrl(bytes),
      filename,
      saveAs: true,
      conflictAction: "uniquify",
    });
    return;
  }
  const url = URL.createObjectURL(new Blob([toArrayBuffer(bytes)]));
  try {
    await browser.downloads.download({ url, filename, saveAs: true, conflictAction: "uniquify" });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

function bytesToDataUrl(bytes: Uint8Array): string {
  const parts: string[] = [];
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunk)));
  }
  return `data:application/octet-stream;base64,${btoa(parts.join(""))}`;
}

function mappedNumbers(det: Detection, memory: SeriesMemory | null): { season?: number; episode?: number } {
  const map = memory?.seasonMap;
  if (map && det.season === map.fromSeason) {
    return {
      season: map.searchSeason,
      episode: det.episode != null ? det.episode + map.episodeOffset : undefined,
    };
  }
  return { season: det.season, episode: det.episode };
}

function toView(result: HostResult): ResultView {
  return {
    key: result.key,
    source: result.source,
    language: result.language,
    release: result.release,
    fileName: result.fileName,
    pageUrl: result.pageUrl,
    hearingImpaired: result.hearingImpaired,
    aiTranslated: result.aiTranslated || result.machineTranslated,
  };
}

async function annotateResults(results: HostResult[], remaining?: number): Promise<ResultView[]> {
  const rows = await allKept();
  return results.map((result) => {
    const saved = rows.some((row) => savedFileMatch(row, result));
    return {
      ...toView(result),
      saved,
      costLabel: saved
        ? "Saved, no download"
        : result.source === "opensubtitles"
          ? `Uses 1 OpenSubtitles download${remaining != null ? ` (${remaining} left)` : ""}`
          : "SubDL",
    };
  });
}

function sourceLabel(kept: KeptRecord): string {
  if (kept.source === "opensubtitles") return "OpenSubtitles";
  if (kept.source === "subdl") return "SubDL";
  if (kept.translated) return kept.fileName;
  return "File on this device";
}

function episodeLabel(det: Detection): string {
  return formatTitleWithNumbers(det.title, det.season, det.episode);
}

function queryFor(det: Detection): string {
  return formatTitleWithNumbers(det.title, det.season, det.episode);
}

function toBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (Array.isArray(value)) return Uint8Array.from(value as number[]);
  return new Uint8Array();
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/** Runs in the page so it can read the Netflix player while the control bar is unmounted. */
function readNetflixPlayerSnapshot(): { title?: string; seriesTitle?: string; season?: number; episode?: number } | null {
  try {
    const root = window as unknown as {
      netflix?: {
        appContext?: {
          state?: {
            playerApp?: {
              getAPI?: () => {
                videoPlayer?: {
                  getAllPlayerSessionIds?: () => string[];
                  getVideoPlayerBySessionId?: (id: string) => { getMovieId?: () => unknown } | null;
                };
                getVideoMetadataByVideoId?: (id: unknown) => {
                  getCurrentVideo?: () => {
                    getTitle?: () => unknown;
                    getSeriesTitle?: () => unknown;
                    getShowTitle?: () => unknown;
                    getEpisodeNumber?: () => unknown;
                    getSeason?: () => { _season?: { seq?: unknown }; seq?: unknown; seasonNumber?: unknown; number?: unknown } | null;
                  } | null;
                };
              };
            };
          };
        };
      };
    };
    const api = root.netflix?.appContext?.state?.playerApp?.getAPI?.();
    const videoPlayer = api?.videoPlayer;
    if (!videoPlayer?.getAllPlayerSessionIds || !videoPlayer.getVideoPlayerBySessionId) return null;
    const ids = videoPlayer.getAllPlayerSessionIds() || [];
    const sessionId = [...ids].reverse().find((id) => String(id).includes("watch")) || ids[ids.length - 1];
    if (!sessionId) return null;
    const player = videoPlayer.getVideoPlayerBySessionId(sessionId);
    const movieId = player?.getMovieId?.();
    if (movieId == null || !api?.getVideoMetadataByVideoId) return null;
    const video = api.getVideoMetadataByVideoId(movieId)?.getCurrentVideo?.();
    if (!video) return null;
    const seasonObj = video.getSeason?.();
    const seq = seasonObj?._season?.seq ?? seasonObj?.seq ?? seasonObj?.seasonNumber ?? seasonObj?.number;
    const episode = video.getEpisodeNumber?.();
    const title = video.getTitle?.();
    const series = video.getSeriesTitle?.() ?? video.getShowTitle?.();
    return {
      title: typeof title === "string" ? title : "",
      seriesTitle: typeof series === "string" ? series : "",
      season: typeof seq === "number" ? seq : undefined,
      episode: typeof episode === "number" ? episode : undefined,
    };
  } catch {
    return null;
  }
}

async function readNetflixMeta(tabId: number, frameId?: number): Promise<unknown> {
  try {
    const target = frameId != null ? { tabId, frameIds: [frameId] } : { tabId };
    const injected = await browser.scripting.executeScript({
      target,
      world: "MAIN",
      func: readNetflixPlayerSnapshot,
    }) as Array<{ result?: unknown }>;
    return injected?.[0]?.result ?? null;
  } catch {
    return null;
  }
}

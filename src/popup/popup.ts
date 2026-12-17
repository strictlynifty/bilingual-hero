import { formatSeasonEpisode } from "../detect/episode-label.ts";
import { friendlyHostMessage } from "../hosts/host-message.ts";
import { LANGUAGES, languageLabel } from "../hosts/languages.ts";
import { FONT_SAMPLE, SUGGESTED_FONTS, fontFamilyName, fontInstalled, subtitleFontStack } from "../shared/fonts.ts";
import { applySavedTheme, setTheme } from "../shared/theme.ts";
import { browserApi } from "../platform/browser.ts";
import type { StatusView } from "../shared/messages.ts";
import type { Settings, StyleSettings, SyncState } from "../shared/types.ts";
import { EMPTY_SYNC } from "../shared/types.ts";
import { driftActive, syncFromOffset } from "../timing/sync.ts";
import { parseOffset, snapToNotch } from "../timing/offset.ts";

const browser = browserApi();
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let tabId = 0;
let status: StatusView | null = null;
let lastFlash = "";
let pendingFile: { name: string; bytes: Uint8Array } | null = null;

fillLanguages($("read"));

document.addEventListener("DOMContentLoaded", () => undefined);

init();

$("read").addEventListener("change", saveLanguages);
$("run").addEventListener("click", async () => {
  const injected = await send({ type: "inject", tabId });
  if (injected && injected.ok === false) {
    $("reasons").textContent = injected.error || "Couldn't run on this page. Click the toolbar button, then try again.";
    return;
  }
  paintRun(true);
  await send({ type: "rescan", tabId });
  await new Promise((resolve) => window.setTimeout(resolve, 700));
  await refresh();
});
$("always").addEventListener("click", alwaysOnThisSite);
$("use-title").addEventListener("click", confirmTitle);
$("slider").addEventListener("input", () => applyOffset(snapToNotch(Number(($("slider") as HTMLInputElement).value)), false));
$("offset-box").addEventListener("change", () => {
  const parsed = parseOffset(($("offset-box") as HTMLInputElement).value);
  if (parsed == null) return;
  applyOffset(parsed, true);
});
$("minus-half").addEventListener("click", () => nudge(-0.5));
$("plus-half").addEventListener("click", () => nudge(0.5));
$("minus-tenth").addEventListener("click", () => nudge(-0.1));
$("plus-tenth").addEventListener("click", () => nudge(0.1));
$("reset-offset").addEventListener("click", () => applyOffset(0, true));
$("sync-list").addEventListener("click", () => {
  browser.tabs.sendMessage(tabId, { type: "open-line-list" }).catch(() => {
    $("reasons").textContent = "Run Bilingual Hero on the video, then tap the line you hear.";
  });
});
$("undo").addEventListener("click", () => send({ type: "undo", tabId }).then(refresh));
$("original").addEventListener("click", () => send({ type: "use-original", tabId }).then(refresh));
$("file").addEventListener("change", async () => {
  const file = ($("file") as HTMLInputElement).files?.[0];
  if (!file) return;
  pendingFile = { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
  const mode = new URLSearchParams(location.search).get("mode");
  if (mode === "file" || mode === "translation") await loadFile(mode === "translation");
});
const inPanelWindow = new URLSearchParams(location.search).has("tabId");
function openPanelWindow(mode: string): void {
  browser.windows.create({
    url: browser.runtime.getURL(`popup.html?tabId=${tabId}&mode=${mode}`),
    type: "popup",
    width: 440,
    height: 760,
  });
}
if (!inPanelWindow) {
  $("load-file").addEventListener("click", (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    openPanelWindow("file");
  }, true);
  $("load-translation").addEventListener("click", (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    openPanelWindow("translation");
  }, true);
}
$("load-file").addEventListener("click", () => loadFile(false));
$("load-translation").addEventListener("click", () => loadFile(true));
$("save-original").addEventListener("click", () => send({ type: "save", which: "original", tabId }).then(showSaveResult));
$("save-srt").addEventListener("click", () => send({ type: "save", which: "srt", tabId }).then(showSaveResult));
$("options").addEventListener("click", () => browser.runtime.openOptionsPage());
$("theme").addEventListener("click", async () => {
  const next = document.documentElement.classList.contains("light") ? "dark" : "light";
  await setTheme(next);
  paintThemeButton();
});
void applySavedTheme().then(paintThemeButton);
buildSwatches("color-swatches", "color", ["#fafafa", "#ffe14a", "#7cc6e6", "#14161a"]);
buildSwatches("outline-swatches", "outline-color", ["#14161a", "#000000", "#fafafa", "#0a5a78"]);
for (const id of ["font-size", "outline", "position", "background", "color", "outline-color"]) {
  $(id).addEventListener("input", queueStyle);
  $(id).addEventListener("change", queueStyle);
}
$("custom-font").addEventListener("change", commitCustomFont);
$("custom-font").addEventListener("keydown", (event) => {
  if ((event as KeyboardEvent).key === "Enter") commitCustomFont();
});
$("stream").addEventListener("change", () => {
  if (status) fillStyle(status.settings);
  queueStyle();
});

async function init(): Promise<void> {
  const forced = Number(new URLSearchParams(location.search).get("tabId"));
  if (Number.isFinite(forced) && forced > 0) tabId = forced;
  else {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    tabId = tab?.id ?? 0;
  }
  if (inPanelWindow) {
    const files = document.getElementById("files") as HTMLDetailsElement | null;
    if (files) files.open = true;
  } else {
    const file = document.getElementById("file");
    const label = file?.closest("label");
    if (label) label.hidden = true;
  }
  const alive = await pingTab();
  if (!alive) await send({ type: "inject", tabId });
  await refresh();
  paintRun(alive || await pingTab());
  if (status) fillStyle(status.settings);
}

async function refresh(): Promise<void> {
  status = await send({ type: "get-status", tabId }) as StatusView;
  render();
}

function render(): void {
  if (!status) return;
  ($("read") as HTMLSelectElement).value = status.settings.read;
  const read = languageLabel(status.settings.read);
  $("pair-note").textContent = status.settings.read
    ? "Subtitles load for this video in the language you chose."
    : "Choosing a language loads subtitles for this video. Nothing is downloaded until then.";
  const det = status.payload?.detection;
  $("detected").textContent = det?.title || "No title yet";
  const episodeLine = formatSeasonEpisode(det?.season, det?.episode);
  const episodeNode = $("episode-line");
  episodeNode.textContent = episodeLine;
  episodeNode.hidden = !episodeLine;
  const standing = status.payload?.action === "confirm" || status.payload?.action === "need-languages" || status.payload?.action === "error";
  const playing = status.payload?.action === "render" && status.settings.read
    ? `${read} subtitles on${status.payload.sourceLabel ? ` · ${status.payload.sourceLabel}` : ""}`
    : "";
  const statusLine = (status.payload?.error ? friendlyHostMessage(status.payload.error) : "")
    || (standing ? status.payload?.notice : "")
    || playing
    || det?.reasons?.[0]
    || (status.payload?.action === "idle" ? "Open the episode or movie. Browse pages are left alone." : "Open a movie or episode, then run Bilingual Hero on the page.");
  $("reasons").textContent = statusLine;
  const flash = status.payload?.flash;
  if (flash && Date.now() - flash.at < 5000 && flash.id !== lastFlash) {
    lastFlash = flash.id;
    $("reasons").textContent = flash.text;
    window.setTimeout(() => {
      if ($("reasons").textContent === flash.text) $("reasons").textContent = statusLine;
    }, 2200);
  }
  const asking = status.payload?.action === "confirm" || status.payload?.action === "need-languages";
  $("confirm-fields").hidden = !asking;
  $("episode-fields").hidden = !asking;
  const confirming = status.payload?.action === "confirm";
  $("use-title").hidden = !confirming;
  $("run").classList.toggle("primary", !confirming);
  $("run").classList.toggle("secondary", confirming);
  $("use-title").classList.toggle("primary", confirming);
  if (det) {
    ($("title") as HTMLInputElement).value = det.title;
    ($("season") as HTMLInputElement).value = det.season != null ? String(det.season) : "";
    ($("episode") as HTMLInputElement).value = det.episode != null ? String(det.episode) : "";
    ($("search-season") as HTMLInputElement).value = det.season != null ? String(det.season) : "";
  }
  const frames = status.frameOrigins ?? [];
  $("frames").hidden = frames.length === 0;
  $("frames").textContent = frames.length ? `The player may be in another frame (${frames.join(", ")}). Allow that site if the overlay is missing.` : "";
  const sync = status.payload?.sync ?? EMPTY_SYNC;
  paintOffset(sync);
  const quota = status.quota;
  const quotaText = (quota.warning ? friendlyHostMessage(quota.warning) : "")
    || (quota.signedIn ? `OpenSubtitles: ${quota.remaining ?? "?"} of ${quota.allowed ?? "?"} left${quota.resetLocal ? `. Resets ${quota.resetLocal}.` : "."}` : "OpenSubtitles is not signed in. Sign in under Options for the full daily allowance.");
  $("quota").textContent = quota.subdlReady ? quotaText : `${quotaText} SubDL key is not set.`;
  $("quota").classList.toggle("quiet", !quota.warning);
  $("quota").hidden = false;
  const rows = status.payload?.results ?? [];
  $("result-count").textContent = rows.length ? `${rows.length} result${rows.length === 1 ? "" : "s"}` : "";
  const results = $("results");
  results.replaceChildren();
  for (const result of rows) {
    const button = document.createElement("button");
    const inUse = Boolean(status.payload?.activeKey && result.key === status.payload.activeKey);
    button.className = inUse ? "choice current" : "choice";
    button.type = "button";
    const label = result.release || result.fileName;
    button.title = label;
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = label;
    const meta = document.createElement("span");
    meta.className = "meta";
    const source = document.createElement("span");
    source.className = "src";
    source.textContent = result.source === "subdl" ? "SubDL" : "OpenSubtitles";
    meta.append(source);
    if (result.hearingImpaired) meta.append(document.createTextNode(" · HI"));
    if (result.aiTranslated) meta.append(document.createTextNode(" · machine or AI"));
    if (result.costLabel) meta.append(document.createTextNode(` · ${result.costLabel}`));
    button.append(name, meta);
    button.addEventListener("click", async () => {
      let response = await send({ type: "pick", tabId, key: result.key, confirmed: false });
      if (response?.needsConfirm) {
        const label = response.costLabel || "This uses an OpenSubtitles download.";
        if (!confirm(`${label} Continue?`)) return;
      } else {
        await refresh();
        return;
      }
      await send({ type: "pick", tabId, key: result.key, confirmed: true });
      await refresh();
    });
    if (result.pageUrl) {
      const link = document.createElement("a");
      link.href = result.pageUrl;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = "Host page";
      link.addEventListener("click", (event) => event.stopPropagation());
      meta.append(document.createTextNode(" · "), link);
    }
    results.append(button);
  }
  const manual = $("manual");
  manual.replaceChildren();
  for (const link of status.payload?.manualLinks ?? []) {
    const a = document.createElement("a");
    a.href = link.url;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = link.name;
    a.style.marginRight = "8px";
    manual.append(a);
  }
  if ((status.payload?.manualLinks ?? []).length) {
    const label = document.createElement("p");
    label.className = "muted";
    label.textContent = "Search it yourself: ";
    label.append(...manual.childNodes);
    manual.replaceChildren(label);
  }
  const mb = status.libraryBytes / (1024 * 1024);
  $("library").textContent = `${status.libraryCount} saved file${status.libraryCount === 1 ? "" : "s"} · ${mb.toFixed(1)} MB`;
}

function paintOffset(sync: SyncState): void {
  const sign = sync.offset > 0 ? "+" : sync.offset < 0 ? "−" : "";
  $("offset-readout").textContent = "";
  const number = document.createElement("span");
  number.textContent = `${sign}${Math.abs(sync.offset).toFixed(2)}`;
  const unit = document.createElement("small");
  unit.textContent = "s";
  $("offset-readout").append(number, unit);
  const abs = Math.abs(sync.offset);
  const amount = abs % 1 === 0 ? String(abs) : abs.toFixed(2);
  $("timing-plain").textContent = sync.offset < 0
    ? `Subtitles ${amount} s earlier`
    : sync.offset > 0
      ? `Subtitles ${amount} s later`
      : driftActive(sync) ? "Drift correction is on" : "Subtitles are in sync";
  const slider = $("slider") as HTMLInputElement;
  const clamped = Math.max(-10, Math.min(10, sync.offset));
  const snapped = snapToNotch(clamped);
  slider.value = String(snapped);
  const pct = ((snapped - Number(slider.min)) / (Number(slider.max) - Number(slider.min))) * 100;
  slider.style.setProperty("--from", `${Math.min(pct, 50)}%`);
  slider.style.setProperty("--to", `${Math.max(pct, 50)}%`);
  ($("offset-box") as HTMLInputElement).value = sync.offset.toFixed(2).replace("-", "−");
}

async function saveLanguages(): Promise<void> {
  await send({
    type: "set-settings",
    settings: {
      read: ($("read") as HTMLSelectElement).value,
    },
  });
  await send({ type: "rescan", tabId });
  await refresh();
}

async function confirmTitle(): Promise<void> {
  const season = num(($("season") as HTMLInputElement).value);
  const episode = num(($("episode") as HTMLInputElement).value);
  await send({
    type: "confirm",
    tabId,
    body: {
      title: ($("title") as HTMLInputElement).value,
      season,
      episode,
      kind: episode != null ? "episode" : "movie",
      searchSeason: num(($("search-season") as HTMLInputElement).value),
      episodeOffset: 0,
    },
  });
  await refresh();
}

async function applyOffset(offset: number, clearDrift: boolean): Promise<void> {
  const current = status?.payload?.sync ?? EMPTY_SYNC;
  const sync = clearDrift ? syncFromOffset(offset) : { ...current, offset };
  await send({ type: "set-sync", tabId, sync });
  await refresh();
}

function nudge(delta: number): void {
  const current = status?.payload?.sync ?? EMPTY_SYNC;
  applyOffset(current.offset + delta, false);
}

async function loadFile(translated: boolean): Promise<void> {
  if (!pendingFile) {
    $("reasons").textContent = "Choose a subtitle file first.";
    return;
  }
  await send({
    type: "import-file",
    tabId,
    fileName: pendingFile.name,
    bytes: [...pendingFile.bytes],
    encoding: ($("encoding") as HTMLSelectElement).value || undefined,
    translated,
  });
  await refresh();
}

async function pingTab(): Promise<boolean> {
  if (!tabId) return false;
  try {
    const response = await browser.tabs.sendMessage(tabId, { type: "ping" });
    return response?.ok === true;
  } catch {
    return false;
  }
}

function paintRun(running: boolean): void {
  const run = $<HTMLButtonElement>("run");
  run.textContent = running ? "Running on this page" : "Run on this page";
  run.disabled = running;
  run.title = running
    ? "Bilingual Hero is on this video. Choose a subtitle language to load subtitles."
    : "Start Bilingual Hero on this video.";
}

async function alwaysOnThisSite(): Promise<void> {
  if (!status?.origin) return;
  const origin = `${status.origin}/*`;
  const granted = await browser.permissions.request({ origins: [origin] });
  if (!granted) return;
  const id = `bh-${Math.abs(hash(origin)).toString(36)}`;
  try {
    await browser.scripting.registerContentScripts([{
      id,
      matches: [origin],
      js: ["content.js"],
      allFrames: true,
      persistAcrossSessions: true,
      runAt: "document_idle",
    }]);
  } catch { /* already registered */ }
  await send({ type: "inject", tabId });
  $("reasons").textContent = "Bilingual Hero will keep running on this site.";
}

function showSaveResult(result: { ok?: boolean; error?: string }): void {
  if (result?.error) $("reasons").textContent = result.error;
}

function fillLanguages(select: HTMLSelectElement): void {
  const blank = document.createElement("option");
  blank.value = "";
  blank.textContent = "Choose";
  select.append(blank);
  for (const language of LANGUAGES) {
    const option = document.createElement("option");
    option.value = language.code;
    option.textContent = language.label;
    select.append(option);
  }
}

function num(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function hash(value: string): number {
  let h = 0;
  for (const char of value) h = (h * 31 + char.charCodeAt(0)) | 0;
  return h;
}

function paintThemeButton(): void {
  const light = document.documentElement.classList.contains("light");
  const button = $("theme");
  button.textContent = light ? "Dark" : "Light";
  button.title = light ? "Switch to dark" : "Switch to light";
  button.setAttribute("aria-label", button.title);
  const logo = document.getElementById("logo") as HTMLImageElement | null;
  if (logo) logo.src = light ? "icons/logo-horizontal.svg" : "icons/logo-horizontal-dark.svg";
}

let chosenFont = "Segoe UI";

function paintFonts(stack: string): void {
  chosenFont = fontFamilyName(stack);
  const host = $("font-choices");
  host.replaceChildren();
  for (const family of SUGGESTED_FONTS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = family === chosenFont ? "font-choice current" : "font-choice";
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = family;
    const sample = document.createElement("span");
    sample.className = "sample";
    sample.style.fontFamily = subtitleFontStack(family);
    sample.textContent = FONT_SAMPLE;
    button.append(name, sample);
    button.addEventListener("click", () => {
      chosenFont = family;
      ($("custom-font") as HTMLInputElement).value = "";
      $("font-note").textContent = "";
      paintFonts(subtitleFontStack(family));
      queueStyle();
    });
    host.append(button);
  }
  const preview = $("font-preview");
  preview.style.fontFamily = subtitleFontStack(chosenFont);
  preview.textContent = FONT_SAMPLE;
}

function commitCustomFont(): void {
  const typed = ($("custom-font") as HTMLInputElement).value.trim();
  const note = $("font-note");
  const preview = $("font-preview");
  if (!typed) {
    note.textContent = "";
    preview.style.fontFamily = subtitleFontStack(chosenFont);
    return;
  }
  if (!fontInstalled(typed)) {
    note.textContent = `${typed} was not found on this computer. Subtitles stay in ${chosenFont}.`;
    preview.style.fontFamily = subtitleFontStack(chosenFont);
    preview.textContent = FONT_SAMPLE;
    return;
  }
  chosenFont = typed;
  note.textContent = "";
  paintFonts(subtitleFontStack(typed));
  queueStyle();
}

function send(message: Record<string, unknown>): Promise<any> {
  return browser.runtime.sendMessage(message);
}

let styleTimer = 0;

function buildSwatches(hostId: string, inputId: string, colors: string[]): void {
  const host = $(hostId);
  for (const color of colors) {
    const button = document.createElement("button");
    button.type = "button";
    button.style.background = color;
    button.setAttribute("aria-label", color);
    button.addEventListener("click", () => {
      ($(inputId) as HTMLInputElement).value = color;
      markSwatch(host, color);
      queueStyle();
    });
    host.append(button);
  }
}

function markSwatch(host: HTMLElement, color: string): void {
  const wanted = color.toLowerCase();
  for (const button of host.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", button.getAttribute("aria-label")?.toLowerCase() === wanted ? "true" : "false");
  }
}

function fillStyle(settings: Settings): void {
  const box = $("stream") as HTMLInputElement;
  if (document.activeElement !== box) box.checked = settings.useStreamStyle;
  const style = box.checked ? settings.streamStyle : settings.style;
  ($("font-size") as HTMLInputElement).value = String(style.fontSize);
  ($("outline") as HTMLInputElement).value = String(style.outlineWidth);
  ($("position") as HTMLInputElement).value = String(style.verticalPosition);
  ($("background") as HTMLInputElement).checked = style.backgroundOn;
  ($("color") as HTMLInputElement).value = style.color;
  ($("outline-color") as HTMLInputElement).value = style.outlineColor;
  markSwatch($("color-swatches"), style.color);
  markSwatch($("outline-swatches"), style.outlineColor);
  paintFonts(style.fontFamily);
}

function queueStyle(): void {
  window.clearTimeout(styleTimer);
  styleTimer = window.setTimeout(() => { void saveStyle(); }, 80);
}

async function saveStyle(): Promise<void> {
  if (!status) return;
  const settings = status.settings;
  const useStreamStyle = ($("stream") as HTMLInputElement).checked;
  const current = useStreamStyle ? settings.streamStyle : settings.style;
  const patch: StyleSettings = {
    ...current,
    fontSize: numberIn(($("font-size") as HTMLInputElement).value, 3, 12, current.fontSize),
    outlineWidth: numberIn(($("outline") as HTMLInputElement).value, 0, 8, current.outlineWidth),
    verticalPosition: numberIn(($("position") as HTMLInputElement).value, 0, 40, current.verticalPosition),
    backgroundOn: ($("background") as HTMLInputElement).checked,
    color: hexOr(($("color") as HTMLInputElement).value, current.color),
    outlineColor: hexOr(($("outline-color") as HTMLInputElement).value, current.outlineColor),
    fontFamily: subtitleFontStack(chosenFont),
  };
  const saved = await send({
    type: "set-settings",
    tabId,
    settings: {
      useStreamStyle,
      style: useStreamStyle ? settings.style : patch,
      streamStyle: useStreamStyle ? patch : settings.streamStyle,
    },
  }) as StatusView;
  if (saved?.settings) status = { ...status, settings: saved.settings };
  markSwatch($("color-swatches"), patch.color);
  markSwatch($("outline-swatches"), patch.outlineColor);
}

function numberIn(value: string, min: number, max: number, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function hexOr(value: string, fallback: string): string {
  const text = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(text)) return text.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(text)) {
    const [r, g, b] = text.slice(1).split("");
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

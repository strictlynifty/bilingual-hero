import { browserApi } from "../platform/browser.ts";
import { FONT_SAMPLE, SUGGESTED_FONTS, fontFamilyName, fontInstalled, subtitleFontStack } from "../shared/fonts.ts";
import { applySavedTheme, setTheme } from "../shared/theme.ts";
import type { QuotaView } from "../shared/messages.ts";
import type { KeptMeta, Settings } from "../shared/types.ts";

const browser = browserApi();
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

type LibraryResponse = { items: KeptMeta[]; bytes: number; count: number };

init();
$("theme").addEventListener("click", async () => {
  const next = document.documentElement.classList.contains("light") ? "dark" : "light";
  await setTheme(next);
  paintThemeButton();
});
void applySavedTheme().then(paintThemeButton);

function paintThemeButton(): void {
  const light = document.documentElement.classList.contains("light");
  const button = $("theme");
  button.textContent = light ? "Dark" : "Light";
  button.title = light ? "Switch to dark" : "Switch to light";
  button.setAttribute("aria-label", button.title);
  const logo = document.getElementById("logo") as HTMLImageElement | null;
  if (logo) logo.src = light ? "icons/logo-horizontal.svg" : "icons/logo-horizontal-dark.svg";
}

$("sign-in").addEventListener("click", async () => {
  const username = ($("os-user") as HTMLInputElement).value.trim();
  const password = ($("os-pass") as HTMLInputElement).value;
  const result = await browser.runtime.sendMessage({ type: "login", username, password });
  ($("os-pass") as HTMLInputElement).value = "";
  $("os-status").textContent = result?.error || (result?.quota?.signedIn ? `Signed in as ${result.quota.username || username}.` : "Sign-in did not complete.");
  if (result?.quota) paintQuota(result.quota);
});

$("sign-out").addEventListener("click", async () => {
  const result = await browser.runtime.sendMessage({ type: "logout" });
  $("os-status").textContent = "Signed out. The token was removed from this device.";
  if (result?.quota) paintQuota(result.quota);
});

$("clear-subdl").addEventListener("click", async () => {
  const result = await browser.runtime.sendMessage({ type: "set-secrets", clear: ["subdl"] });
  ($("subdl-key") as HTMLInputElement).value = "";
  $("key-status").textContent = result?.error || "SubDL key removed from this device.";
  if (result?.quota) paintSubdlKeyState(result.quota);
});

$("save-keys").addEventListener("click", async () => {
  const result = await browser.runtime.sendMessage({
    type: "set-secrets",
    subdlKey: ($("subdl-key") as HTMLInputElement).value.trim(),
  });
  $("key-status").textContent = result?.error || "Saved on this device.";
  if (result?.quota) paintQuota(result.quota);
});

$("save-style").addEventListener("click", saveStyle);
$("custom-font").addEventListener("change", commitCustomFont);
$("clear-library").addEventListener("click", async () => {
  if (!confirm("Remove every subtitle file saved on this device?")) return;
  await browser.runtime.sendMessage({ type: "library-clear" });
  await loadLibrary();
});

async function init(): Promise<void> {
  const status = await browser.runtime.sendMessage({ type: "get-status" });
  const settings = status.settings as Settings;
  const quota = status.quota as QuotaView;
  paintQuota(quota);
  ($("os-user") as HTMLInputElement).value = quota.username ?? "";
  ($("stream") as HTMLInputElement).checked = settings.useStreamStyle;
  ($("signs") as HTMLInputElement).checked = settings.hideSigns;
  ($("hi") as HTMLSelectElement).value = settings.hearingImpaired;
  const style = settings.useStreamStyle ? settings.streamStyle : settings.style;
  ($("font-size") as HTMLInputElement).value = String(style.fontSize);
  ($("color") as HTMLInputElement).value = style.color;
  ($("outline") as HTMLInputElement).value = String(style.outlineWidth);
  ($("outline-color") as HTMLInputElement).value = style.outlineColor;
  ($("position") as HTMLInputElement).value = String(style.verticalPosition);
  ($("background") as HTMLInputElement).checked = style.backgroundOn;
  paintFonts(style.fontFamily);
  await loadLibrary();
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
}

function paintSubdlKeyState(quota: QuotaView): void {
  $("subdl-key-state").textContent = quota.subdlReady ? "SubDL key saved on this device." : "No SubDL key saved.";
}

function paintQuota(quota: QuotaView): void {
  paintSubdlKeyState(quota);
  const key = quota.opensubtitlesKey === "missing"
    ? "This copy was built without the OpenSubtitles app key."
    : "OpenSubtitles app key: built in.";
  $("os-key-state").textContent = key;
  $("os-status").textContent = quota.signedIn
    ? `Signed in${quota.username ? ` as ${quota.username}` : ""}. ${quota.remaining ?? "?"} of ${quota.allowed ?? "?"} downloads left${quota.resetLocal ? `. Resets ${quota.resetLocal}.` : "."}`
    : "Not signed in.";
}

async function saveStyle(): Promise<void> {
  const status = await browser.runtime.sendMessage({ type: "get-status" });
  const settings = status.settings as Settings;
  const useStreamStyle = ($("stream") as HTMLInputElement).checked;
  const patch = {
    fontSize: Number(($("font-size") as HTMLInputElement).value),
    color: ($("color") as HTMLInputElement).value,
    outlineWidth: Number(($("outline") as HTMLInputElement).value),
    outlineColor: ($("outline-color") as HTMLInputElement).value,
    verticalPosition: Number(($("position") as HTMLInputElement).value),
    backgroundOn: ($("background") as HTMLInputElement).checked,
    fontFamily: subtitleFontStack(chosenFont),
  };
  const tabs = await browser.tabs.query({ active: true });
  const video = (tabs as Array<{ id?: number; url?: string }>).find((tab) => tab.id != null && !String(tab.url || "").startsWith(browser.runtime.getURL("")));
  await browser.runtime.sendMessage({
    type: "set-settings",
    tabId: video?.id,
    settings: {
      useStreamStyle,
      hideSigns: ($("signs") as HTMLInputElement).checked,
      hearingImpaired: ($("hi") as HTMLSelectElement).value,
      style: useStreamStyle ? settings.style : { ...settings.style, ...patch },
      streamStyle: useStreamStyle ? { ...settings.streamStyle, ...patch } : settings.streamStyle,
    },
  });
  $("key-status").textContent = "Style saved for this device. A series can still keep its own offset.";
}

async function loadLibrary(): Promise<void> {
  const library = await browser.runtime.sendMessage({ type: "library" }) as LibraryResponse;
  const mb = library.bytes / (1024 * 1024);
  $("space").textContent = `${library.count} file${library.count === 1 ? "" : "s"} · ${mb.toFixed(1)} MB on this device. Files are kept until you clear them.`;
  const list = $("library-list");
  list.replaceChildren();
  for (const item of library.items.slice(0, 40)) {
    const row = document.createElement("div");
    row.className = "item";
    const text = document.createElement("span");
    text.textContent = `${item.label} · ${(item.bytes / 1024).toFixed(0)} KB`;
    const button = document.createElement("button");
    button.className = "ghost";
    button.type = "button";
    button.textContent = "Remove";
    button.addEventListener("click", async () => {
      await browser.runtime.sendMessage({ type: "library-delete", id: item.id });
      await loadLibrary();
    });
    row.append(text, button);
    list.append(row);
  }
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const html = readFileSync(new URL("./options.html", import.meta.url), "utf8");
const ts = readFileSync(new URL("./options.ts", import.meta.url), "utf8");
const popup = readFileSync(new URL("../popup/popup.ts", import.meta.url), "utf8");

test("Options has a SubDL key status line right after the SubDL key field, which stays a password field", () => {
  assert.match(html, /<input id="subdl-key" type="password"[^>]*\/>\s*<\/label>\s*<p id="subdl-key-state"/);
});

test("Options says whether a SubDL key is saved, based only on subdlReady, and never shows the key", () => {
  assert.match(ts, /quota\.subdlReady \? "SubDL key saved on this device\." : "No SubDL key saved\."/);
  assert.doesNotMatch(ts, /\$\("subdl-key"\) as HTMLInputElement\)\.value = [^"]/);
});

test("Options updates the SubDL key status on load, after Save keys, and after Remove SubDL key", () => {
  assert.match(ts, /function paintQuota\(quota: QuotaView\): void \{\s*paintSubdlKeyState\(quota\);/);
  const save = ts.slice(ts.indexOf('$("save-keys")'), ts.indexOf('$("save-style")'));
  assert.match(save, /if \(result\?\.quota\) paintQuota\(result\.quota\);/);
  const remove = ts.slice(ts.indexOf('$("clear-subdl")'), ts.indexOf('$("save-keys")'));
  assert.match(remove, /if \(result\?\.quota\) paintSubdlKeyState\(result\.quota\);/);
});

test("popup still says 'SubDL key is not set.' when no SubDL key is saved", () => {
  assert.ok(popup.includes('quota.subdlReady ? quotaText : `${quotaText} SubDL key is not set.`'));
});

test("Options keeps the username note, the free-account hint, and the SubDL controls", () => {
  assert.doesNotMatch(html, /App key override/);
  assert.doesNotMatch(html, /tmdb/i);
  assert.match(html, /id="os-user"[^>]*aria-describedby="os-user-note"/);
  assert.match(html, /id="os-user-note"[^>]*>Use your OpenSubtitles username, not your email\./);
  assert.match(html, />Make a free account for 20 downloads a day\.</);
  assert.match(html, /id="save-keys"/);
  assert.match(html, /id="clear-subdl"/);
  assert.match(html, />Tip this release</);
  assert.match(html, /href="https:\/\/strictlynifty\.gumroad\.com"[^>]*>Tip this release</);
  assert.match(html, /href="https:\/\/strictlynifty\.xyz"/);
  assert.match(html, /href="https:\/\/github\.com\/strictlynifty"/);
  assert.match(html, /href="https:\/\/linktr\.ee\/strictlynifty"/);
  assert.doesNotMatch(html, /URL to be added/);
  assert.match(html, /href="https:\/\/www\.opensubtitles\.com\/en\/support_us"/);
  assert.match(html, />Support OpenSubtitles</);
  assert.match(html, /href="https:\/\/subdl\.com\/pro"/);
  assert.match(html, />Support SubDL with a Plus plan</);
  assert.doesNotMatch(html, /src\/config\/keys\.ts/);
  assert.doesNotMatch(ts, /appKeyOverride|tmdbKeyOverride/);
});

test("the popup and the results panel use the exact OpenSubtitles credit", () => {
  const popupHtml = readFileSync(new URL("../popup/popup.html", import.meta.url), "utf8");
  const overlay = readFileSync(new URL("../content/overlay.ts", import.meta.url), "utf8");
  assert.match(popupHtml, /Subtitles provided by <a href="https:\/\/www\.opensubtitles\.com"/);
  assert.doesNotMatch(popupHtml, /Subtitles by /);
  assert.match(overlay, /Subtitles provided by OpenSubtitles\.com/);
  assert.match(overlay, /Subtitles provided by /);
  assert.doesNotMatch(overlay, /Subtitles by /);
});

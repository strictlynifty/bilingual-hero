import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fontFamilyName, subtitleFontStack } from "./fonts.ts";

test("a chosen subtitle font keeps Segoe UI as the fallback", () => {
  assert.equal(subtitleFontStack("Verdana"), '"Verdana", "Segoe UI", system-ui, sans-serif');
  assert.equal(subtitleFontStack("Segoe UI"), '"Segoe UI", system-ui, sans-serif');
  assert.equal(fontFamilyName('system-ui, "Segoe UI", Roboto, sans-serif'), "Segoe UI");
  assert.equal(fontFamilyName(subtitleFontStack("Tahoma")), "Tahoma");
});

test("subtitle lines use the font stored on the overlay", () => {
  const source = readFileSync(new URL("../content/overlay.ts", import.meta.url), "utf8");
  assert.match(source, /font-family: var\(--font/);
});

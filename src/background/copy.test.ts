import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name === "packages" || name === ".git") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(ts|js|mjs|html|css|json|md|txt)$/.test(name)) out.push(path);
  }
  return out;
}

test("loaded toasts say subtitles loaded", () => {
  const typo = ["subtitle", "d"].join("");
  const files = walk(".");
  const hits: string[] = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    if (new RegExp(`\\b${typo}\\b`, "i").test(text)) hits.push(file);
  }
  assert.deepEqual(hits, []);
  const background = readFileSync("src/background/main.ts", "utf8");
  assert.match(background, /subtitles loaded for/);
  assert.equal(background.includes(`${typo} loaded`), false);
});

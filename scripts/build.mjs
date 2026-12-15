import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const version = "0.1.13";
const shared = {
  bundle: true,
  format: "iife",
  target: "es2022",
  legalComments: "none",
};

const hostPermissions = [
  "*://*.crunchyroll.com/*",
  "*://static.crunchyroll.com/*",
  "*://api.opensubtitles.com/*",
  "*://vip-api.opensubtitles.com/*",
  "*://*.opensubtitles.com/*",
  "*://*.opensubtitles.org/*",
  "*://api.subdl.com/*",
  "*://dl.subdl.com/*",
  "*://*.subdl.com/*",
];

const PLACEHOLDER = "REPLACE_WITH_OPENSUBTITLES_APP_KEY";
const packaging = process.argv.includes("--package");

function suppliedAppKey() {
  const raw = process.env.OPENSUBTITLES_APP_KEY;
  if (typeof raw !== "string") return "";
  return raw.trim();
}

function keyIsUsable(value) {
  return value.length >= 8 && !value.includes("REPLACE_WITH_");
}

const appKey = suppliedAppKey();
if (packaging && !keyIsUsable(appKey)) {
  console.error("Cannot package a release: set OPENSUBTITLES_APP_KEY in the environment. The value is not printed.");
  process.exit(1);
}
if (!keyIsUsable(appKey)) {
  console.warn("Warning: OPENSUBTITLES_APP_KEY is not set. This development build keeps the placeholder and cannot sign in to OpenSubtitles.");
}

function manifest(browserName) {
  const base = {
    manifest_version: 3,
    name: "Bilingual Hero",
    version,
    description: "One subtitle language over the site's own player, for the host of a watch session.",
    action: {
      default_title: "Bilingual Hero",
      default_popup: "popup.html",
      default_icon: { 16: "icons/icon-16.png", 32: "icons/icon-32.png" },
    },
    icons: { 16: "icons/icon-16.png", 32: "icons/icon-32.png", 48: "icons/icon-48.png", 128: "icons/icon-128.png" },
    permissions: ["storage", "activeTab", "scripting", "downloads", "tabs"],
    host_permissions: hostPermissions,
    optional_host_permissions: ["*://*/*"],
    content_scripts: [{
      matches: ["*://*.crunchyroll.com/*"],
      js: ["content.js"],
      all_frames: true,
      run_at: "document_idle",
    }],
    commands: {
      "nudge-earlier": { suggested_key: { default: "Alt+Comma" }, description: "Subtitles 0.1 s earlier" },
      "nudge-later": { suggested_key: { default: "Alt+Period" }, description: "Subtitles 0.1 s later" },
      "nudge-earlier-notch": { suggested_key: { default: "Alt+Shift+Comma" }, description: "Subtitles 0.5 s earlier" },
      "nudge-later-notch": { suggested_key: { default: "Alt+Shift+Period" }, description: "Subtitles 0.5 s later" },
    },
    options_ui: { page: "options.html", open_in_tab: true },
    content_security_policy: { extension_pages: "script-src 'self'; object-src 'self'" },
    web_accessible_resources: [{ resources: ["icons/brandmark.svg", "icons/icon-128.png"], matches: ["*://*/*"] }],
  };
  if (browserName === "firefox") {
    base.background = { scripts: ["background.js"] };
    base.browser_specific_settings = {
      gecko: {
        id: "bilingual-hero@bilingualhero.addon",
        strict_min_version: "140.0",
        data_collection_permissions: {
          required: ["websiteContent", "authenticationInfo"],
        },
      },
    };
  } else {
    base.background = { service_worker: "background.js" };
    base.minimum_chrome_version = "120";
  }
  return base;
}

async function emit(browserName) {
  const out = join(root, "dist", browserName);
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await build({
    ...shared,
    entryPoints: [join(root, "src/background/main.ts")],
    outfile: join(out, "background.js"),
  });
  await build({
    ...shared,
    entryPoints: [join(root, "src/content/main.ts")],
    outfile: join(out, "content.js"),
  });
  await build({
    ...shared,
    entryPoints: [join(root, "src/popup/popup.ts")],
    outfile: join(out, "popup.js"),
  });
  await build({
    ...shared,
    entryPoints: [join(root, "src/options/options.ts")],
    outfile: join(out, "options.js"),
  });
  await cp(join(root, "src/popup/popup.html"), join(out, "popup.html"));
  await cp(join(root, "src/popup/popup.css"), join(out, "popup.css"));
  await cp(join(root, "src/options/options.html"), join(out, "options.html"));
  await cp(join(root, "src/options/options.css"), join(out, "options.css"));
  await cp(join(root, "icons"), join(out, "icons"), { recursive: true });
  await writeFile(join(out, "manifest.json"), JSON.stringify(manifest(browserName), null, 2));
  await injectAppKey(out);
}

async function injectAppKey(out) {
  if (!keyIsUsable(appKey)) return;
  const backgroundPath = join(out, "background.js");
  const bundled = await readFile(backgroundPath, "utf8");
  const needle = JSON.stringify(PLACEHOLDER);
  if (!bundled.includes(needle)) {
    console.error("The background bundle has no placeholder to replace, so the app key was not added.");
    process.exit(1);
  }
  const next = bundled.split(needle).join(JSON.stringify(appKey));
  if (next.includes(PLACEHOLDER)) {
    console.error("The placeholder was still in the background bundle after replacement.");
    process.exit(1);
  }
  await writeFile(backgroundPath, next);
  const others = ["content.js", "popup.js", "options.js", "popup.html", "options.html", "popup.css", "options.css", "manifest.json"];
  for (const name of others) {
    const text = await readFile(join(out, name), "utf8");
    if (text.includes(appKey)) {
      console.error(`The app key appeared outside background.js (${name}). The build stopped.`);
      process.exit(1);
    }
  }
}

await emit("firefox");
await emit("chrome");

if (process.argv.includes("--package")) {
  const destDir = join(root, "packages");
  await mkdir(destDir, { recursive: true });
  const xpi = join(destDir, `bilingual-hero-${version}-firefox.xpi`);
  await rm(xpi, { force: true });
  await zipDirectory(join(root, "dist/firefox"), xpi);
  const zip = join(destDir, `bilingual-hero-${version}-firefox.zip`);
  await rm(zip, { force: true });
  await zipDirectory(join(root, "dist/firefox"), zip);
  const chromeZip = join(destDir, `bilingual-hero-${version}-chrome.zip`);
  await rm(chromeZip, { force: true });
  await zipDirectory(join(root, "dist/chrome"), chromeZip);
  console.log(xpi);
  console.log(zip);
  console.log(chromeZip);
}

function zipDirectory(source, destination) {
  return new Promise((resolve, reject) => {
    const child = spawn("zip", ["-r", "-X", destination, "."], { cwd: source, stdio: "inherit" });
    child.on("exit", (code) => code === 0 ? resolve() : reject(new Error(`zip exited ${code}`)));
  });
}

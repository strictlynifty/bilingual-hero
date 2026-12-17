# Contributing

Bilingual Hero is a general overlay for any video site. It puts any subtitle language over the site's own player for the host of a watch session. It does not translate inside the extension, and it does not add a second subtitle line.

Support and bug reports go to GitHub Issues https://github.com/strictlynifty/bilingual-hero/issues.

The code is MIT. The StrictlyNifty name and logo, and the Bilingual Hero name and logo, are not covered. See [TRADEMARKS.md](../TRADEMARKS.md).

## Requirements

Node.js 22 or later.

```bash
npm install
npm test
npm run build
npm run lint:ext
```

`npm test` runs every `src/**/*.test.ts` file. The tests do not open a live site and do not need an app key.

`npm run build` writes `dist/firefox` and `dist/chrome`. `npm run lint:ext` checks the Firefox build. Firefox's `strict_min_version` is 140.0. Chrome's `minimum_chrome_version` is 120.

## The OpenSubtitles app key

The public source keeps the placeholder `REPLACE_WITH_OPENSUBTITLES_APP_KEY` in `src/config/keys.ts`. Do not paste a key into that file, and do not commit one.

A local `npm run build` warns and keeps the placeholder. That copy cannot sign in to OpenSubtitles.

A release package reads `OPENSUBTITLES_APP_KEY` from the environment and writes it into `background.js` only. It does not print the key, and it does not write the key back into `src/`. Packaging without the variable exits with an error.

```bash
OPENSUBTITLES_APP_KEY="…" npm run package
```

`npm run package` runs the tests, then builds `packages/bilingual-hero-0.1.15-firefox.xpi`, a matching Firefox zip, and `packages/bilingual-hero-0.1.15-chrome.zip`.

Do not commit a `.env` file, the key, or a package built with the key. `dist/` and `packages/` are gitignored.

Users sign in with their own free OpenSubtitles account. SubDL stays optional. Each person adds their own free SubDL key in Options. Do not pool keys, and do not ask for a SubDL password.

## Tests and fixtures

`fixtures/subtitles/README.txt` says where each file came from. `big-buck-bunny.srt` is the Creative Commons Attribution 3.0 captions for Big Buck Bunny. The `.srt`, `.ass`, and `.ssa` files next to it were written for cases that caption file does not cover: italics, sign styles, and an `.ssa` script.

## What this tree does not do

Store accounts for Firefox Add-ons and the Chrome Web Store are not set up yet. Do not submit this tree to a store from here. Edge and Opera listings are left for later. There is no Safari version.

A signed Firefox package needs an addons.mozilla.org account. This tree does not sign one.

## Branding

Final logo files are in `icons/` (used by the extension) and copied in [docs/branding/](branding/). Rejected logo directions are not in this tree.

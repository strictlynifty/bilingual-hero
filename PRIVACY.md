# Bilingual Hero privacy policy

Last updated: December 16, 2026

Bilingual Hero is a browser extension by StrictlyNifty. It shows any subtitle language over the video playing on a web page.

## What the extension sends, and to whom

**OpenSubtitles (api.opensubtitles.com and related OpenSubtitles hosts).** To find subtitles, the extension sends the title of the movie or episode read from the page, plus the season and episode number when the page shows them, and the subtitle languages you chose. Requests include the extension's own OpenSubtitles app key and a User-Agent naming the extension and its version. If you sign in, your OpenSubtitles username and password are sent to OpenSubtitles to sign in. The password is not saved. After sign-in, the sign-in token OpenSubtitles returns is sent with later requests.

**SubDL (api.subdl.com and dl.subdl.com).** Only if you save your own SubDL key in Options. The extension then sends the same kind of search (title, movie or series, languages) together with your SubDL key, and downloads the chosen subtitle file from SubDL.

**Nothing else.** The extension has no analytics, no tracking, and no remote code. It does not send your browsing history, the addresses of pages you visit, or your saved subtitle files to StrictlyNifty or anyone else. Page addresses are read on your device only, to work out the title.

## What stays on your device

Stored in the browser's local extension storage: your settings (subtitle language, style, theme), your OpenSubtitles username, the OpenSubtitles sign-in token, the optional SubDL key, and remembered choices for series. Subtitle files you load or download are saved in the extension's local database on your device. These are stored on this device, not encrypted. Passwords are not stored. You can remove saved subtitle files in Options, sign out to remove the token, and remove the extension to delete all of it.

## Permissions

The extension asks for access to Crunchyroll and to the OpenSubtitles and SubDL servers. Access to other sites is asked for only when you click "Always on this site", and only for that site.

## Third-party services

OpenSubtitles and SubDL handle the data they receive under their own privacy policies: https://www.opensubtitles.com and https://subdl.com.

## Changes

If this policy changes, the updated version will be posted at the same address.

## Contact

Questions: [GitHub Issues](https://github.com/strictlynifty/bilingual-hero/issues), or through https://strictlynifty.xyz.

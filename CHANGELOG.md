# Changelog

## 0.1.14

- Netflix, Disney+, and Hulu title detection skips cookie, consent, and dialog text, including OneTrust headings, and does not fill that text in when the tab title is only the site name.
- A title confirmed with Use this title stays on that watch page. A later rescan cannot replace loaded subtitles with a different low-confidence title, clear the other results, or show the SubDL key message over a file that already loaded.
- With no SubDL key, search uses OpenSubtitles only. A successful OpenSubtitles load does not include SubDL rows or the SubDL key error.
- The subtitle overlay stays above the player in a window, including after the player swaps the video element, and moves into a fullscreen container when the site fullscreens one. Fullscreen on the video element itself still uses the player text track.
- A SubDL download link's query string is not part of the saved file name.
- SubDL search for a known season asks for that season and does not offer the same episode from another season. A season pack for the requested season is still included.
- A season zip is opened on the requested episode. S01E01, 1x01, and E01 are used before a bare number, and the 01 in S01 is not treated as episode 1.

## 0.1.13

First public source release.

- Any subtitle language over the site's own player, for the host of a watch session.
- Sign in with a free OpenSubtitles account. The app key ships with a release build. The public source keeps a placeholder, and the key is added at build time.
- Optional SubDL key, saved on this device, with a status line in Options.
- Options asks for an OpenSubtitles username, not an email, and links to a free account.
- The credit line is "Subtitles provided by OpenSubtitles.com" in the popup, Options, and the results panel.
- Firefox 140 or later.
- A number in a page address is only a hint. It is not treated as proof of the title.
- Test subtitles are a Creative Commons Attribution 3.0 caption file for Big Buck Bunny, plus original files written for the cases that file does not cover.

## Earlier builds

Builds before 0.1.13 were private working copies. They are not part of this history.

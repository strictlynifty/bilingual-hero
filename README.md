<p align="center"><img src="docs/branding/readme-banner.png" alt="Bilingual Hero: any subtitle language over the site's own player" width="100%"></p>

# Bilingual Hero

**Any subtitle language over the site's own player, for the host of a watch session.**

Bilingual Hero is a general overlay for any video site. It draws one line of subtitles over the player the site already has. It never replaces that player. Further sites can be tested later.

Version 0.1.16 · By StrictlyNifty

Bilingual Hero is live on the Chrome Web Store and Firefox Add-ons.

- Chrome Web Store: [https://chromewebstore.google.com/detail/pjiafbegnoegfbbjdfofiogbmafakcoa](https://chromewebstore.google.com/detail/pjiafbegnoegfbbjdfofiogbmafakcoa)
- Firefox Add-ons: [https://addons.mozilla.org/addon/bilingual-hero/](https://addons.mozilla.org/addon/bilingual-hero/)
- GitHub: [GitHub release: coming once published]

**[Tip this release](https://strictlynifty.gumroad.com)**

Tips welcome. The download on Gumroad is free. Pay what you want, $0 is fine, with a suggested $3 tip.

StrictlyNifty:

- [Website](https://strictlynifty.xyz)
- [GitHub](https://github.com/strictlynifty)
- [Linktree](https://linktr.ee/strictlynifty)

## What it does

The host of a watch session installs Bilingual Hero and picks any subtitle language. Nothing downloads until a language is set. Friends watch along on a screen share. They do not install the extension.

The extension reads the title from the page and finds matching subtitles. The line is drawn on top of the site's own video, so it is part of the picture the host shares. Play, pause, seek, and volume still belong to the site's player.

- **Subtitles from OpenSubtitles.** Sign in with your own free OpenSubtitles account in Options. One app key ships with the extension. You do not create or paste an API key. Your password is sent to OpenSubtitles to sign in and is not saved.
- **Your own subtitle files.** Load an `.srt`, `.ass`, `.vtt`, or `.zip` file from the popup. `.ssa` files also load.
- **No translation inside the extension.** Save a file, have it translated outside, and load it back with **Load translation**.
- **Timing shortcuts.** Move the subtitles 0.1 s or 0.5 s earlier or later with the keyboard. You can change the keys.
- **Next episode.** When the next episode starts, Bilingual Hero finds its subtitles in the same language.
- **Other video sites.** Open the popup on the video. That starts Bilingual Hero on the page. Choose a subtitle language and the subtitles load. **Run on this page** starts it again. **Always on this site** keeps it there for the next episode. On Crunchyroll it can start with the page.
- **Dark mode by default.** The popup and Options open in dark mode. A button in each header switches to light mode.

You can also change the size, font, color, and position of the subtitles.

SubDL is an optional backup source. It is used only if you add your own free SubDL key in Options. A free SubDL key allows 2,000 searches a day.

## Browsers

Tested in Firefox, Zen and Chrome; should work in Chromium browsers such as Edge, Brave and Opera, but those haven't been tested yet.

Firefox 140 or later. Chromium browsers need version 120 or later. There is no Safari version.

## Install

In Chrome, install Bilingual Hero from the [Chrome Web Store](https://chromewebstore.google.com/detail/pjiafbegnoegfbbjdfofiogbmafakcoa). In Firefox and Zen, install it from [Firefox Add-ons](https://addons.mozilla.org/addon/bilingual-hero/). You can also install from the downloaded files. See the [install guide](docs/install.md).

**Firefox and Zen**

Install from [Firefox Add-ons](https://addons.mozilla.org/addon/bilingual-hero/).

To install from a downloaded `.xpi` instead (for example Zen or testing):

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on**.
3. Pick `bilingual-hero-0.1.16-firefox.xpi`.

This install is temporary. It disappears when the browser restarts. Use it for the downloaded file.

To update a temporary install, load the new version over the old one, then click **Reload** in `about:debugging`. Removing the temporary add-on first wipes settings.

**Chrome and other Chromium browsers**

1. Unzip `bilingual-hero-0.1.16-chrome.zip`.
2. Open the extensions page: `chrome://extensions`, `edge://extensions`, `brave://extensions`, or `opera://extensions`.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and pick the folder that contains `manifest.json`.

Edge, Brave, and Opera use that same folder. They haven't been tested yet.

## First use

1. **Sign in to OpenSubtitles.** Open Options from the gear in the popup. Use your OpenSubtitles username, not your email. If you don't have an account, make a free one for 20 downloads a day at [OpenSubtitles.com](https://www.opensubtitles.com).
2. **Choose the subtitle language.** Open the popup and pick it under **Subtitle language**. Nothing is downloaded until a language is set.
3. **Play the video.** Start the movie or episode and open the popup. Choosing a subtitle language loads subtitles once a long video has been playing for a few seconds.
4. **Check the title if asked.** If the extension is not sure of the title, it asks "Is this the right title?". Fix it and click **Use this title**.

## Download limits

- OpenSubtitles, signed out: **5 downloads a day per IP**. OpenSubtitles says this is not a quota to build a product on. Signing in with a free account is the documented path.
- OpenSubtitles, free account: **20 downloads a day**.
- The count resets at **midnight UTC**. Downloading the same file again **within 3 hours is free**.
- SubDL: a free SubDL key allows 2,000 searches a day.

## Keyboard shortcuts

| Shortcut | What it does |
|---|---|
| `Alt` + `,` | Subtitles 0.1 s earlier |
| `Alt` + `.` | Subtitles 0.1 s later |
| `Alt` + `Shift` + `,` | Subtitles 0.5 s earlier |
| `Alt` + `Shift` + `.` | Subtitles 0.5 s later |

To change the keys in Firefox or Zen, open `about:addons`, click the gear, and choose **Manage Extension Shortcuts**. In Chrome and other Chromium browsers, open `chrome://extensions/shortcuts`. You can also use the timing buttons in the popup.

## Documentation

- [Install guide](docs/install.md)
- [User guide](docs/user-guide.md)
- [Privacy statement](docs/privacy.md)
- [Contributing](docs/contributing.md)
- [Changelog](CHANGELOG.md)

## Credits

Subtitles provided by [OpenSubtitles.com](https://www.opensubtitles.com).

Support the services:

- [Support OpenSubtitles](https://www.opensubtitles.com/en/support_us)
- [Support SubDL with a Plus plan](https://subdl.com/pro)

## License and support

The code is [MIT](LICENSE). The StrictlyNifty name and logo, and the Bilingual Hero name and logo, are not covered by that license. See [TRADEMARKS.md](TRADEMARKS.md).

**Support:** GitHub Issues https://github.com/strictlynifty/bilingual-hero/issues

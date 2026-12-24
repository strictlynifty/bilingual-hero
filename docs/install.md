# Install Bilingual Hero 0.1.16

Bilingual Hero is a general overlay for any video site. It draws any subtitle language over the site's own player. It never replaces that player.

Tested in Firefox, Zen and Chrome; should work in Chromium browsers such as Edge, Brave and Opera, but those haven't been tested yet.

Firefox 140 or later. Chromium browsers need version 120 or later. There is no Safari version.

Bilingual Hero is live on the Chrome Web Store and Firefox Add-ons. Install Chrome from the Chrome Web Store. Firefox and Zen can install from Firefox Add-ons:

- Chrome Web Store: [https://chromewebstore.google.com/detail/pjiafbegnoegfbbjdfofiogbmafakcoa](https://chromewebstore.google.com/detail/pjiafbegnoegfbbjdfofiogbmafakcoa)
- Firefox Add-ons: [https://addons.mozilla.org/addon/bilingual-hero/](https://addons.mozilla.org/addon/bilingual-hero/)
- GitHub: [GitHub release: coming once published]

The temporary install below is an alternative for people using the downloaded `.xpi` (for example Zen or testing). The steps below use the downloaded files; Chrome users can also install that way.

**[Tip this release](https://strictlynifty.gumroad.com)**

## Firefox and Zen

Install from Firefox Add-ons: [https://addons.mozilla.org/addon/bilingual-hero/](https://addons.mozilla.org/addon/bilingual-hero/)

The steps below are an alternative for the downloaded `.xpi` (for example Zen or testing).

This install is temporary. It is removed when the browser restarts. Use it for the downloaded file. It does not need a signature.

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on**.
3. Choose `bilingual-hero-0.1.16-firefox.xpi`.

The toolbar button is the Bilingual Hero mark. The popup and Options open in dark mode. Light is the button in the header of either page.

### Update a temporary install

Install the new version **over** the old one. Load Temporary Add-on with the new `.xpi`, then click **Reload** in `about:debugging`.

Removing the temporary add-on first wipes settings.

## Chrome

1. Unzip `bilingual-hero-0.1.16-chrome.zip`.
2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the unzipped folder that has `manifest.json` in it.
5. Pin Bilingual Hero if you want the toolbar button.

This stays after a restart, as long as the folder is not moved or deleted.

## Edge, Brave, and Opera

These browsers haven't been tested yet. They use the same unpacked folder as Chrome.

1. Unzip `bilingual-hero-0.1.16-chrome.zip`.
2. Open the extensions page: `edge://extensions`, `brave://extensions`, or `opera://extensions`.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the folder that contains `manifest.json`.

Edge and Opera add-on stores are left for later. Do not expect a listing there yet.

## First use

1. Open Options from the gear in the popup and sign in to your free OpenSubtitles account. Use your OpenSubtitles username, not your email. Make a free account for 20 downloads a day at [OpenSubtitles.com](https://www.opensubtitles.com) if you need one.
2. Paste your free SubDL key if you have one, then click **Save keys**. A free SubDL key allows 2,000 searches a day.
3. In the popup, choose the subtitle language. That loads subtitles. Nothing downloads until a language is set.
4. Opening the popup starts Bilingual Hero on that page. **Run on this page** starts it again. **Always on this site** keeps it for the next episode. On Crunchyroll it can start with the page.

Passwords are not stored. Keys and the OpenSubtitles sign-in token are stored on this device, not encrypted.

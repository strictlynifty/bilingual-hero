# Privacy

Bilingual Hero 0.1.14 does not include analytics and does not load remote code.

Settings and subtitle files stay on this device. You can clear the saved files in Options.

Page titles, and the season and episode when the page shows them, are sent to OpenSubtitles so it can search. If you save a SubDL key, the same search is also sent to SubDL. A number in a page address is only a hint. It is not sent to a movie database, and it is not treated as proof of the title.

Signing in sends your OpenSubtitles username and password to OpenSubtitles. The password is not saved. The sign-in token stays on this device. The SubDL key, if you add one, also stays on this device. Options says that keys and the token are stored on this device, not encrypted.

The Firefox manifest declares `websiteContent` and `authenticationInfo`. Firefox's built-in data-consent screen covers those declarations. That screen needs Firefox 140 or later, which is the minimum version of this extension.

The extension does not replace the site's player and does not touch DRM or protected playback.

Support is GitHub Issues https://github.com/strictlynifty/bilingual-hero/issues.

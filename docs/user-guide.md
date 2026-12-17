# User guide

Bilingual Hero is for the host of a watch session. Only the host installs it. It puts any subtitle language over the site's own player and never replaces that player. There is no translation inside the extension, and there is no paid subscription.

Dark mode is the default. The Light button in the popup and in Options switches the other way. The choice is remembered.

## Subtitle language

Open the popup and choose **Subtitle language**. Nothing downloads until a language is set.

When the episode changes, the next episode's subtitles load in the same language.

## OpenSubtitles

Sign in from Options with your own free OpenSubtitles account. One app key ships with the extension. You do not create an API key.

Use your OpenSubtitles username, not your email. If OpenSubtitles rejects the sign-in, Options says: "OpenSubtitles didn't accept that username or password. Use your OpenSubtitles username, not your email."

Make a free account for 20 downloads a day. The link is on the Options page and goes to [OpenSubtitles.com](https://www.opensubtitles.com).

### Download limits

- OpenSubtitles, signed out: **5 downloads a day per IP**. OpenSubtitles says this is not a quota to build a product on. Signing in with a free account is the documented path.
- OpenSubtitles, free account: **20 downloads a day**.
- The count resets at **midnight UTC**. Downloading the same file again **within 3 hours is free**.

The popup shows the remaining count OpenSubtitles returns, and a warning when two or fewer are left.

## SubDL

SubDL is optional. Paste your own free key in Options and click **Save keys**. **Remove SubDL key** deletes it from this device. Options says "SubDL key saved on this device." or "No SubDL key saved."

A free SubDL key allows 2,000 searches a day.

Leave the field blank to keep the key already saved on this device. The field is never refilled with the saved key.

## On a video

Start the movie or episode and open the popup. That starts Bilingual Hero on the page. Choose a subtitle language. That is what loads subtitles, once a long video (about five minutes or more) has been playing for a few seconds and the title has stayed the same. A trailer, a paused page, or a title that is still changing does not start a download.

**Run on this page** starts Bilingual Hero on this video again. **Always on this site** asks the browser for permission on that one site, so the next episode can keep working after a temporary grant would have expired. Neither is required once Bilingual Hero is already running.

If the extension is not sure of the title, the panel asks "Is this the right title?". Fix it and click **Use this title**. That answer is remembered for the series.

**Search as season** is a manual season override for the search. It is not a separate account setting. When the season is missing, the line says "Episode 1" and the search uses the episode number only.

Drag a subtitle line to move it up or down. Double-click the line, or choose **Reset position**, to put it back under the site's own captions. The line stays at the bottom center when the player goes fullscreen.

The site's own play, pause, seek, and volume controls still work while a line is showing. The overlay does not cover clicks except on the subtitle line and the small Bilingual Hero button.

If the player already offers the language you are reading, Bilingual Hero uses that track and does not spend a download.

On a series, use the site's next episode. The next file should load in the same language. Undo and the other files are on the panel and in the popup. Each result says whether it is already saved or whether choosing it uses an OpenSubtitles download. Each result links to its page on OpenSubtitles or SubDL.

If the picture is inside a frame from another site, the popup names that frame. Allow that site when the browser asks.

## Timing

The slider snaps every 0.5 seconds, from −10 s to +10 s. The box accepts values outside that, including `-1,25`, `−1.25`, and `+0.5`. Negative means the line appears earlier.

`Alt` + `,` and `Alt` + `.` nudge by 0.1 s. `Alt` + `Shift` + `,` and `Alt` + `Shift` + `.` nudge by 0.5 s. Rebind them in `about:addons` (the gear, then **Manage Extension Shortcuts**) or at `chrome://extensions/shortcuts`.

**Tap when you hear it:** on the video, open the line list and tap the line being spoken. One tap sets the offset. A second tap later in the episode corrects drift. Typing a new offset clears that drift correction.

Offset is remembered per series on that site.

## Look

Size, text colour, outline, plate, position, font, and stream mode are in the popup under Look. They change the line on the video as you move them. Options shows the same saved values.

Font choices are Verdana, Arial, Tahoma, Segoe UI, and Trebuchet MS, plus a field for another family installed on this computer. The button on the video appears while the pointer is moving over the picture.

Stream mode uses larger type and a plate, for a share of about 720p.

## Files

**Save file** writes the download as it arrived. **Save as .srt** writes a plain copy named with the title, episode, and language. Have that file translated outside the extension, then use **Load translation**. The translated file becomes the current track, keeps the offset, and **Original file** switches back.

Options shows how much space the saved files use. Clear removes them. Loading a file you already saved does not call the subtitle hosts again.

A ZIP of `.srt`, `.vtt`, or `.ass` loads, including a ZIP64 pack whose 32-bit sizes are stored in the extra field. RAR and 7z are refused in plain language. A ZIP with no subtitle file says "This ZIP has no subtitle files."

Signs in `.ass` files (on-screen labels, not dialogue) are hidden unless you turn that off in Options.

## Credits

Subtitles provided by [OpenSubtitles.com](https://www.opensubtitles.com).

Support the services:

- [Support OpenSubtitles](https://www.opensubtitles.com/en/support_us)
- [Support SubDL with a Plus plan](https://subdl.com/pro)

**[Tip this release](https://strictlynifty.gumroad.com)**

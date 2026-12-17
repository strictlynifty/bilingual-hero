/**
 * OpenSubtitles application key.
 *
 * The public source keeps the placeholder below. A release build reads
 * OPENSUBTITLES_APP_KEY from the environment and writes it into the bundled
 * background script only. It is not written back into this file, and it is
 * not printed.
 *
 * One key ships with the extension. The host signs in with their own free
 * OpenSubtitles account; they do not create an API key, and they do not paste
 * one in Options.
 *
 * Do not put a SubDL key, a password, or an OpenSubtitles session token here.
 */
export const OPENSUBTITLES_APP_KEY = "REPLACE_WITH_OPENSUBTITLES_APP_KEY";

export const APP_NAME = "Bilingual Hero";
export const APP_VERSION = "0.1.14";
export const USER_AGENT = `${APP_NAME} v${APP_VERSION}`;

export function isPlaceholderKey(value: string | undefined | null): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  return trimmed.length === 0 || trimmed.startsWith("REPLACE_WITH_");
}

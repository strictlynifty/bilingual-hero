/**
 * OpenSubtitles sometimes returns its own status line instead of JSON.
 * That line is not something to show on the video.
 */
export function friendlyHostMessage(raw: string): string {
  const text = String(raw || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  const rateLimit = /rate\s*limit|too many requests|throttle limit/i.test(text);
  const apiDump = /opensubtitles/i.test(text) && /rest api/i.test(text);
  if (rateLimit || apiDump) {
    const when = text.match(/(\d{1,2}\/\d{1,2}\/\d{4},\s*\d{1,2}:\d{2}(?::\d{2})?\s*[AP]M)/i);
    if (when) return `OpenSubtitles is limiting requests until ${when[1]}.`;
    return "OpenSubtitles is limiting requests right now. Try again in a moment.";
  }
  const open = (text.match(/\(/g) || []).length;
  const close = (text.match(/\)/g) || []).length;
  if (open !== close && /opensubtitles|ratelimit|rest api/i.test(text)) {
    return "OpenSubtitles didn't answer in a way we can use. Try again in a moment.";
  }
  return text;
}

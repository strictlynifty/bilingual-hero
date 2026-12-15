import type { Cue } from "../shared/types.ts";
import { normalizeMarkup } from "./markup.ts";
import { parseTimestamp } from "./time.ts";

export function parseSrt(text: string): Cue[] {
  const body = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = body.split(/\n{2,}/);
  const cues: Cue[] = [];
  for (const block of blocks) {
    const lines = block.split("\n").filter((line) => line.trim().length > 0);
    if (lines.length < 2) continue;
    let timeLine = lines[0];
    let textLines = lines.slice(1);
    if (!timeLine.includes("-->") && lines[1]?.includes("-->")) {
      timeLine = lines[1];
      textLines = lines.slice(2);
    }
    const cue = cueFromArrow(timeLine, textLines.join("\n"));
    if (cue) cues.push(cue);
  }
  return cues;
}

export function cueFromArrow(timeLine: string, text: string): Cue | null {
  const match = timeLine.match(/(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})/);
  if (!match) return null;
  const start = parseTimestamp(match[1]);
  const end = parseTimestamp(match[2]);
  if (start == null || end == null || end < start) return null;
  const position = /\{[^}]*\ban8\b/i.test(text) ? "top" : "bottom";
  const cleaned = normalizeMarkup(text);
  if (!cleaned) return null;
  return { start, end, text: cleaned, position, sign: false, italic: /<i>/i.test(cleaned) };
}

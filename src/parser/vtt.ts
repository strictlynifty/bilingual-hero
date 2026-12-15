import type { Cue } from "../shared/types.ts";
import { cueFromArrow } from "./srt.ts";

export function parseVtt(text: string): Cue[] {
  const body = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = body.split("\n");
  const cues: Cue[] = [];
  let i = 0;
  if (/^WEBVTT/i.test(lines[0] ?? "")) i = 1;
  while (i < lines.length) {
    if (lines[i].trim() === "") {
      i++;
      continue;
    }
    if (/^(NOTE|STYLE|REGION)\b/i.test(lines[i])) {
      i++;
      while (i < lines.length && lines[i].trim() !== "") i++;
      continue;
    }
    let timeLine = lines[i];
    if (!timeLine.includes("-->") && lines[i + 1]?.includes("-->")) {
      i++;
      timeLine = lines[i];
    }
    i++;
    const text: string[] = [];
    while (i < lines.length && lines[i].trim() !== "") {
      text.push(lines[i]);
      i++;
    }
    const cue = cueFromArrow(timeLine, text.join("\n"));
    if (cue) cues.push(cue);
  }
  return cues;
}

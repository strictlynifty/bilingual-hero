import type { Cue } from "../shared/types.ts";
import { assTextToMarkup } from "./markup.ts";
import { parseTimestamp } from "./time.ts";

interface AssStyle {
  italic: boolean;
  alignment: number;
  sign: boolean;
}

export function isSignStyle(name: string): boolean {
  return /(^|[^a-z])(sign|signs|song|songs|titlecard)([^a-z]|$)/i.test(name.replace(/_/g, " "));
}

export function parseAss(text: string): Cue[] {
  const body = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const styles = new Map<string, AssStyle>();
  let styleFields = ["Name", "Fontname", "Fontsize", "PrimaryColour", "SecondaryColour", "OutlineColour", "BackColour", "Bold", "Italic", "Underline", "StrikeOut", "ScaleX", "ScaleY", "Spacing", "Angle", "BorderStyle", "Outline", "Shadow", "Alignment", "MarginL", "MarginR", "MarginV", "Encoding"];
  let eventFields = ["Layer", "Start", "End", "Style", "Name", "MarginL", "MarginR", "MarginV", "Effect", "Text"];
  let section = "";
  const cues: Cue[] = [];

  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith(";") || line.startsWith("!:")) continue;
    if (line.startsWith("[") && line.endsWith("]")) {
      section = line.slice(1, -1).toLowerCase();
      continue;
    }
    if (section.includes("styles") && line.toLowerCase().startsWith("format:")) {
      styleFields = line.slice(line.indexOf(":") + 1).split(",").map((part) => part.trim());
      continue;
    }
    if (section.includes("styles") && line.toLowerCase().startsWith("style:")) {
      const cols = splitCommaFields(line.slice(line.indexOf(":") + 1), styleFields.length);
      const at = (name: string) => cols[styleFields.findIndex((item) => item.toLowerCase() === name.toLowerCase())] ?? "";
      const name = at("Name").trim();
      const italicFlag = at("Italic").trim();
      const alignment = Number(at("Alignment") || "2");
      styles.set(name, {
        italic: italicFlag === "-1" || italicFlag === "1",
        alignment: Number.isFinite(alignment) ? alignment : 2,
        sign: isSignStyle(name),
      });
      continue;
    }
    if (section === "events" && line.toLowerCase().startsWith("format:")) {
      eventFields = line.slice(line.indexOf(":") + 1).split(",").map((part) => part.trim());
      continue;
    }
    if (section === "events" && line.toLowerCase().startsWith("dialogue:")) {
      const cols = splitCommaFields(line.slice(line.indexOf(":") + 1), eventFields.length);
      const field = (name: string) => cols[eventFields.findIndex((item) => item.toLowerCase() === name.toLowerCase())] ?? "";
      const start = parseTimestamp(field("Start").trim());
      const end = parseTimestamp(field("End").trim());
      if (start == null || end == null || end < start) continue;
      const styleName = field("Style").trim();
      const style = styles.get(styleName);
      const sign = style?.sign ?? isSignStyle(styleName);
      const alignment = style?.alignment ?? 2;
      const top = alignment >= 7 && alignment <= 9;
      const markup = assTextToMarkup(field("Text"), style?.italic ?? false);
      if (!markup) continue;
      cues.push({
        start,
        end,
        text: markup,
        position: top ? "top" : "bottom",
        sign,
        italic: /<i>/i.test(markup) || (style?.italic ?? false),
      });
    }
  }
  return cues;
}

function splitCommaFields(input: string, count: number): string[] {
  const parts: string[] = [];
  let rest = input.trim();
  for (let i = 0; i < count - 1; i++) {
    const idx = rest.indexOf(",");
    if (idx < 0) {
      parts.push(rest.trim());
      rest = "";
      break;
    }
    parts.push(rest.slice(0, idx).trim());
    rest = rest.slice(idx + 1);
  }
  parts.push(rest.trim());
  while (parts.length < count) parts.push("");
  return parts;
}

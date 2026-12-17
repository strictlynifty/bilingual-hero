import type { Cue } from "../shared/types.ts";
import { formatTimestampSrt } from "./time.ts";

export function cuesToSrt(cues: Cue[], hideSigns = false): string {
  const visible = cues.filter((cue) => !(hideSigns && cue.sign));
  const blocks = visible.map((cue, index) => {
    const text = cue.text.replace(/<br\s*\/?>/gi, "\n");
    return `${index + 1}\n${formatTimestampSrt(cue.start)} --> ${formatTimestampSrt(cue.end)}\n${text}`;
  });
  return blocks.join("\n\n") + (blocks.length ? "\n" : "");
}

export function safeFileName(title: string, season: number | undefined, episode: number | undefined, language: string, ext: string): string {
  const clean = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim() || "subtitles";
  const ep = season != null && episode != null
    ? ` S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}`
    : "";
  const lang = language.replace(/[^\w-]+/g, "") || "sub";
  return `${clean}${ep} [${lang}].${cleanExtension(ext)}`;
}

/** The extension after the last dot. Query strings, fragments, and characters a file name cannot use are dropped. */
export function fileExtension(fileName: string, fallback = "srt"): string {
  const base = fileName.split(/[?#]/, 1)[0] ?? "";
  const dot = base.lastIndexOf(".");
  const raw = dot >= 0 && dot < base.length - 1 ? base.slice(dot + 1) : fallback;
  return cleanExtension(raw, cleanExtension(fallback));
}

function cleanExtension(ext: string, fallback = "srt"): string {
  const raw = (ext.split(/[?#]/, 1)[0] ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const spare = fallback.toLowerCase().replace(/[^a-z0-9]+/g, "");
  return raw || spare || "srt";
}

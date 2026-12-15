import type { Cue } from "../shared/types.ts";
import { parseAss } from "./ass.ts";
import { archiveKind, decodeSubtitleBytes, type SubtitleEncoding } from "./encoding.ts";
import { parseSrt } from "./srt.ts";
import { parseVtt } from "./vtt.ts";
import { unzip, ZipRefuse } from "./zip.ts";

export type SubtitleFormat = "srt" | "vtt" | "ass" | "ssa";

export interface ParsedFile {
  name: string;
  format: SubtitleFormat;
  encoding: SubtitleEncoding;
  cues: Cue[];
  bytes: Uint8Array;
}

export type ParseOutcome =
  | { ok: true; files: ParsedFile[]; warnings: string[] }
  | { ok: false; reason: string };

const SUBTITLE_EXT = /\.(srt|vtt|ass|ssa)$/i;

export async function parseSubtitleBytes(
  bytes: Uint8Array,
  fileName = "",
  encoding?: SubtitleEncoding,
): Promise<ParseOutcome> {
  if (bytes.length === 0) return { ok: false, reason: "This file is empty." };
  const kind = archiveKind(bytes);
  if (kind === "rar" || kind === "7z") {
    return {
      ok: false,
      reason: "RAR and 7z aren't supported. Unzip the archive and load the .srt, .vtt, or .ass file.",
    };
  }
  if (kind === "zip" || fileName.toLowerCase().endsWith(".zip")) {
    return parseZip(bytes, encoding);
  }
  const decoded = decodeSubtitleBytes(bytes, encoding);
  const format = detectFormat(decoded.text, fileName);
  if (!format) {
    return { ok: false, reason: "This file doesn't look like an .srt, .vtt, or .ass/.ssa subtitle." };
  }
  const cues = parseByFormat(decoded.text, format);
  if (cues.length === 0) {
    return { ok: false, reason: "No subtitle lines were found in this file." };
  }
  return {
    ok: true,
    files: [{ name: fileName || `subtitles.${format}`, format, encoding: decoded.encoding, cues, bytes }],
    warnings: [],
  };
}

async function parseZip(bytes: Uint8Array, encoding?: SubtitleEncoding): Promise<ParseOutcome> {
  let entries;
  try {
    entries = await unzip(bytes);
  } catch (error) {
    if (error instanceof ZipRefuse) return { ok: false, reason: error.message };
    return { ok: false, reason: "This ZIP could not be read." };
  }
  const warnings: string[] = [];
  const files: ParsedFile[] = [];
  let sawNestedZip = false;
  for (const entry of entries) {
    const base = entry.name.split("/").pop() ?? entry.name;
    if (archiveKind(entry.bytes) === "zip" || base.toLowerCase().endsWith(".zip")) {
      sawNestedZip = true;
      continue;
    }
    if (archiveKind(entry.bytes) === "rar" || archiveKind(entry.bytes) === "7z") {
      warnings.push(`${base} is a RAR or 7z archive and was skipped.`);
      continue;
    }
    const decoded = decodeSubtitleBytes(entry.bytes, encoding);
    const format = detectFormat(decoded.text, base);
    if (!format) continue;
    const cues = parseByFormat(decoded.text, format);
    if (cues.length === 0) continue;
    files.push({ name: base, format, encoding: decoded.encoding, cues, bytes: entry.bytes });
  }
  if (files.length === 0) {
    return { ok: false, reason: "This ZIP has no subtitle files." };
  }
  if (sawNestedZip) warnings.push("A nested ZIP was skipped. Open one level only.");
  return { ok: true, files, warnings };
}

export function detectFormat(text: string, fileName = ""): SubtitleFormat | null {
  const sample = text.slice(0, 4000);
  if (/^\uFEFF?\[Script Info\]/i.test(sample) || /\n\[Events\]/i.test(sample) || /^\[Events\]/im.test(sample)) {
    return /ScriptType:\s*v4\.00\+/i.test(sample) || fileName.toLowerCase().endsWith(".ass") ? "ass" : "ssa";
  }
  if (/^\uFEFF?WEBVTT/i.test(sample)) return "vtt";
  if (/\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}/.test(sample)) {
    return fileName.toLowerCase().endsWith(".vtt") ? "vtt" : "srt";
  }
  const ext = fileName.toLowerCase().match(SUBTITLE_EXT);
  if (ext) return ext[1].toLowerCase() as SubtitleFormat;
  return null;
}

function parseByFormat(text: string, format: SubtitleFormat): Cue[] {
  if (format === "ass" || format === "ssa") return parseAss(text);
  if (format === "vtt") return parseVtt(text);
  return parseSrt(text);
}

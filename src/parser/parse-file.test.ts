import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { decodeSubtitleBytes } from "./encoding.ts";
import { parseSubtitleBytes } from "./parse-file.ts";
import { cuesToSrt } from "./to-srt.ts";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures/subtitles");

test("parses a Creative Commons SRT", async () => {
  const bytes = readFileSync(join(fixtures, "big-buck-bunny.srt"));
  const parsed = await parseSubtitleBytes(bytes, "big-buck-bunny.srt");
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.files[0].format, "srt");
  assert.equal(parsed.files[0].cues[0].text, "[SERENE MUSIC]");
  assert.ok(parsed.files[0].cues.some((cue) => cue.start > 90));
  assert.ok(parsed.files[0].cues.some((cue) => cue.text.includes("\n")));
});

test("parses an SRT and keeps italics", async () => {
  const bytes = readFileSync(join(fixtures, "sample-italics.srt"));
  const parsed = await parseSubtitleBytes(bytes, "sample-italics.srt");
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.files[0].cues[0].text, "The gate is open.");
  assert.ok(parsed.files[0].cues[0].start > 90);
  const italic = parsed.files[0].cues.find((cue) => cue.text.includes("<i>"));
  assert.ok(italic);
  assert.match(italic?.text ?? "", /Wait for me/);
});

test("parses ASS by contents, hides sign styles, keeps dialogue", async () => {
  const bytes = readFileSync(join(fixtures, "sample-dialogue.ass"));
  const parsed = await parseSubtitleBytes(bytes, "renamed.txt");
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.files[0].format, "ass");
  const cues = parsed.files[0].cues;
  assert.equal(cues[0].text, "The path is still open.");
  assert.ok(cues.some((cue) => cue.sign), "expected sign styles");
  const dialogue = cues.filter((cue) => !cue.sign);
  assert.ok(dialogue.length > 50);
  assert.ok(dialogue.some((cue) => cue.text.includes("\n")));
  const renamed = await parseSubtitleBytes(bytes, "notes.srt");
  assert.equal(renamed.ok, true);
  if (renamed.ok) assert.equal(renamed.files[0].format, "ass");
});

test("parses a short SSA file", async () => {
  const bytes = readFileSync(join(fixtures, "sample-short.ssa"));
  const parsed = await parseSubtitleBytes(bytes, "sample-short.ssa");
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.files[0].format, "ssa");
  assert.ok(parsed.files[0].cues.length > 10);
});

test("detects encoding: UTF-8, UTF-16, and Windows-1252 ñ", () => {
  const utf8 = new TextEncoder().encode("Señor, ñ");
  assert.equal(decodeSubtitleBytes(utf8).encoding, "utf-8");
  assert.equal(decodeSubtitleBytes(utf8).text, "Señor, ñ");

  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("Señor, ñ", "utf16le")]);
  const decoded16 = decodeSubtitleBytes(utf16);
  assert.equal(decoded16.encoding, "utf-16le");
  assert.equal(decoded16.text, "Señor, ñ");

  const latin = Uint8Array.from([0x53, 0x65, 0xf1, 0x6f, 0x72]);
  const decodedLatin = decodeSubtitleBytes(latin);
  assert.equal(decodedLatin.encoding, "windows-1252");
  assert.equal(decodedLatin.text, "Señor");
  assert.equal(decodeSubtitleBytes(latin, "utf-8").text.includes("\uFFFD") || decodeSubtitleBytes(latin, "windows-1252").text === "Señor", true);
});

test("loads a Windows-1252 SRT and a UTF-16 SRT", async () => {
  const body = "1\n00:00:01,000 --> 00:00:02,000\nSeñor\n";
  const latin = Buffer.concat([
    Buffer.from("1\n00:00:01,000 --> 00:00:02,000\n", "ascii"),
    Buffer.from([0x53, 0x65, 0xf1, 0x6f, 0x72, 0x0a]),
  ]);
  const parsedLatin = await parseSubtitleBytes(latin, "es.srt");
  assert.equal(parsedLatin.ok, true);
  if (parsedLatin.ok) assert.equal(parsedLatin.files[0].cues[0].text, "Señor");

  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(body, "utf16le")]);
  const parsed16 = await parseSubtitleBytes(utf16, "es.srt");
  assert.equal(parsed16.ok, true);
  if (parsed16.ok) {
    assert.equal(parsed16.files[0].encoding, "utf-16le");
    assert.equal(parsed16.files[0].cues[0].text, "Señor");
  }
});

test("parses VTT from contents, including a renamed file", async () => {
  const vtt = `WEBVTT

00:00:01.000 --> 00:00:03.000
Hello <i>there</i>
`;
  const parsed = await parseSubtitleBytes(new TextEncoder().encode(vtt), "captions.txt");
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.files[0].format, "vtt");
  assert.equal(parsed.files[0].cues[0].text, "Hello <i>there</i>");
});

test("opens a ZIP of an ASS file and refuses a ZIP with no subtitles", async () => {
  const ass = readFileSync(join(fixtures, "sample-dialogue.ass"));
  const zipped = zipStore([{ name: "sample-dialogue.ass", data: ass }]);
  const parsed = await parseSubtitleBytes(zipped, "subs.zip");
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.files.length, 1);
    assert.equal(parsed.files[0].format, "ass");
    assert.match(parsed.files[0].cues[0].text, /.{3,}/);
  }

  const deflated = zipDeflate([{ name: "episode.srt", data: Buffer.from("1\n00:00:01,000 --> 00:00:02,000\nHola\n") }]);
  const parsedDeflate = await parseSubtitleBytes(deflated, "pack.bin");
  assert.equal(parsedDeflate.ok, true);
  if (parsedDeflate.ok) assert.equal(parsedDeflate.files[0].cues[0].text, "Hola");

  const videoOnly = zipStore([{ name: "movie.mp4", data: Buffer.from("not a subtitle") }]);
  const refused = await parseSubtitleBytes(videoOnly, "movie.zip");
  assert.equal(refused.ok, false);
  if (!refused.ok) assert.equal(refused.reason, "This ZIP has no subtitle files.");
});

test("a ZIP with bytes after the central directory still opens", async () => {
  const srt = Buffer.from("1\n00:00:01,000 --> 00:00:02,000\nPilot\n");
  const zipped = zipStore([{ name: "Show.S01E01.srt", data: srt }]);
  const trailing = Buffer.concat([zipped, Buffer.from("trailing-after-central-directory")]);
  const parsed = await parseSubtitleBytes(trailing, "pack.zip");
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.equal(parsed.files[0].cues[0].text, "Pilot");

  const fake = Buffer.alloc(22);
  fake.writeUInt32LE(0x06054b50, 0);
  fake.writeUInt16LE(1, 10);
  fake.writeUInt32LE(0xffffffff, 16);
  const withFake = Buffer.concat([zipped, Buffer.from("ORPHEUS"), fake]);
  const again = await parseSubtitleBytes(withFake, "pack.zip");
  assert.equal(again.ok, true);
  if (again.ok) assert.equal(again.files[0].cues[0].text, "Pilot");
});

test("a ZIP64 archive with 0xFFFFFFFF size fields still opens", async () => {
  const srt = Buffer.from("1\n00:00:01,000 --> 00:00:02,000\nPilot\n");
  const sizes = zip64Archive(srt, "Show.S01E01.srt", false);
  const parsed = await parseSubtitleBytes(sizes, "pack.zip");
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.equal(parsed.files[0].cues[0].text, "Pilot");

  const shifted = zip64Archive(srt, "Show.S01E01.srt", true);
  const again = await parseSubtitleBytes(shifted, "pack.zip");
  assert.equal(again.ok, true);
  if (again.ok) assert.equal(again.files[0].cues[0].text, "Pilot");
});

test("refuses RAR and 7z in plain language", async () => {
  const rar = await parseSubtitleBytes(Uint8Array.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07]), "a.rar");
  assert.equal(rar.ok, false);
  if (!rar.ok) assert.match(rar.reason, /RAR and 7z aren't supported/);
  const seven = await parseSubtitleBytes(Uint8Array.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]), "a.7z");
  assert.equal(seven.ok, false);
});

test("Save as SRT round-trips cue text and times", async () => {
  const bytes = readFileSync(join(fixtures, "big-buck-bunny.srt"));
  const parsed = await parseSubtitleBytes(bytes, "attached.srt");
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const srt = cuesToSrt(parsed.files[0].cues.slice(0, 3));
  const again = await parseSubtitleBytes(new TextEncoder().encode(srt), "copy.srt");
  assert.equal(again.ok, true);
  if (!again.ok) return;
  assert.equal(again.files[0].cues[0].text, parsed.files[0].cues[0].text);
  assert.ok(Math.abs(again.files[0].cues[0].start - parsed.files[0].cues[0].start) < 0.002);
});

function zipStore(files: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  return zipEntries(files.map((file) => ({ ...file, method: 0, compressed: file.data })));
}

function zipDeflate(files: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  return zipEntries(files.map((file) => ({
    ...file,
    method: 8,
    compressed: deflateRawSync(file.data),
  })));
}

function zipEntries(files: Array<{ name: string; data: Uint8Array; method: number; compressed: Uint8Array }>): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(file.method, 8);
    local.writeUInt32LE(file.compressed.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const crc = crc32(file.data);
    local.writeUInt32LE(crc, 14);
    locals.push(local, name, Buffer.from(file.compressed));
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(file.method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(file.compressed.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += local.length + name.length + file.compressed.length;
  }
  const centralStart = offset;
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(centralStart, 16);
  return Buffer.concat([...locals, ...centrals, eocd]);
}

function zip64Extra(values: number[]): Buffer {
  const body = Buffer.alloc(values.length * 8);
  values.forEach((value, index) => body.writeUInt32LE(value, index * 8));
  const header = Buffer.alloc(4);
  header.writeUInt16LE(0x0001, 0);
  header.writeUInt16LE(body.length, 2);
  return Buffer.concat([header, body]);
}

/** 32-bit sizes are 0xFFFFFFFF. Real sizes live in extra field 0x0001. */
function zip64Archive(data: Buffer, fileName: string, hideOffset: boolean): Buffer {
  const name = Buffer.from(fileName);
  const crc = crc32(data);
  const localExtra = zip64Extra([data.length, data.length]);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(45, 4);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(0xffffffff, 18);
  local.writeUInt32LE(0xffffffff, 22);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(localExtra.length, 28);
  const centralValues = hideOffset ? [data.length, data.length, 0] : [data.length, data.length];
  const centralExtra = zip64Extra(centralValues);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(45, 4);
  central.writeUInt16LE(45, 6);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(0xffffffff, 20);
  central.writeUInt32LE(0xffffffff, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt16LE(centralExtra.length, 30);
  central.writeUInt32LE(hideOffset ? 0xffffffff : 0, 42);
  const localBytes = Buffer.concat([local, name, localExtra, data]);
  const centralBytes = Buffer.concat([central, name, centralExtra]);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralBytes.length, 12);
  eocd.writeUInt32LE(localBytes.length, 16);
  return Buffer.concat([localBytes, centralBytes, eocd]);
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

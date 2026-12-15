export type SubtitleEncoding = "utf-8" | "utf-16le" | "utf-16be" | "windows-1252";

export interface DecodedText {
  text: string;
  encoding: SubtitleEncoding;
}

export function decodeSubtitleBytes(
  bytes: Uint8Array,
  override?: SubtitleEncoding,
): DecodedText {
  if (override) {
    return { text: decodeAs(bytes, override, true), encoding: override };
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: new TextDecoder("utf-8").decode(bytes.subarray(3)), encoding: "utf-8" };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: new TextDecoder("utf-16le").decode(bytes.subarray(2)), encoding: "utf-16le" };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { text: new TextDecoder("utf-16be").decode(bytes.subarray(2)), encoding: "utf-16be" };
  }
  try {
    return {
      text: new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      encoding: "utf-8",
    };
  } catch {
    return {
      text: new TextDecoder("windows-1252").decode(bytes),
      encoding: "windows-1252",
    };
  }
}

function decodeAs(bytes: Uint8Array, encoding: SubtitleEncoding, stripBom: boolean): string {
  let data = bytes;
  if (stripBom && encoding === "utf-8" && data.length >= 3 && data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) {
    data = data.subarray(3);
  }
  if (stripBom && encoding === "utf-16le" && data.length >= 2 && data[0] === 0xff && data[1] === 0xfe) {
    data = data.subarray(2);
  }
  if (stripBom && encoding === "utf-16be" && data.length >= 2 && data[0] === 0xfe && data[1] === 0xff) {
    data = data.subarray(2);
  }
  return new TextDecoder(encoding).decode(data);
}

export function archiveKind(bytes: Uint8Array): "zip" | "rar" | "7z" | "none" {
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07)) {
    return "zip";
  }
  if (bytes.length >= 6 && bytes[0] === 0x52 && bytes[1] === 0x61 && bytes[2] === 0x72 && bytes[3] === 0x21) {
    return "rar";
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x37 &&
    bytes[1] === 0x7a &&
    bytes[2] === 0xbc &&
    bytes[3] === 0xaf &&
    bytes[4] === 0x27 &&
    bytes[5] === 0x1c
  ) {
    return "7z";
  }
  return "none";
}

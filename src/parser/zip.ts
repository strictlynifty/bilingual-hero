export interface ZipEntry {
  name: string;
  bytes: Uint8Array;
}

const MAX_ZIP_BYTES = 8 * 1024 * 1024;
const MAX_ENTRIES = 40;
const MAX_ENTRY_BYTES = 2 * 1024 * 1024;

export class ZipRefuse extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZipRefuse";
  }
}

const ZIP64_SENTINEL_16 = 0xffff;
const ZIP64_SENTINEL_32 = 0xffffffff;

export async function unzip(bytes: Uint8Array): Promise<ZipEntry[]> {
  if (bytes.length > MAX_ZIP_BYTES) {
    throw new ZipRefuse("This ZIP is too large (limit 8 MB).");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEocd(bytes);
  if (eocd < 0) throw new ZipRefuse("This ZIP could not be read.");
  let entryCount = view.getUint16(eocd + 10, true);
  let centralOffset = view.getUint32(eocd + 16, true);
  if (entryCount === ZIP64_SENTINEL_16 || centralOffset === ZIP64_SENTINEL_32) {
    const zip64 = readZip64Central(bytes, eocd);
    if (!zip64) throw new ZipRefuse("This ZIP could not be read.");
    if (entryCount === ZIP64_SENTINEL_16) entryCount = zip64.count;
    if (centralOffset === ZIP64_SENTINEL_32) centralOffset = zip64.offset;
  }
  if (entryCount > MAX_ENTRIES) {
    throw new ZipRefuse(`This ZIP has too many files (limit ${MAX_ENTRIES}).`);
  }
  const entries: ZipEntry[] = [];
  let cursor = centralOffset;
  for (let n = 0; n < entryCount; n++) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new ZipRefuse("This ZIP could not be read.");
    }
    const method = view.getUint16(cursor + 10, true);
    let compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    let localOffset = view.getUint32(cursor + 42, true);
    const nameStart = cursor + 46;
    const name = new TextDecoder("utf-8").decode(bytes.subarray(nameStart, nameStart + nameLength));
    const extra = bytes.subarray(nameStart + nameLength, nameStart + nameLength + extraLength);
    const zip64Sizes = compressedSize === ZIP64_SENTINEL_32
      || uncompressedSize === ZIP64_SENTINEL_32
      || localOffset === ZIP64_SENTINEL_32;
    if (zip64Sizes) {
      const resolved = parseZip64Extra(extra, {
        uncompressed: uncompressedSize === ZIP64_SENTINEL_32,
        compressed: compressedSize === ZIP64_SENTINEL_32,
        offset: localOffset === ZIP64_SENTINEL_32,
      });
      if (compressedSize === ZIP64_SENTINEL_32) compressedSize = needSize(resolved.compressed);
      if (localOffset === ZIP64_SENTINEL_32) localOffset = needSize(resolved.offset);
    }
    cursor += 46 + nameLength + extraLength + commentLength;
    if (name.endsWith("/")) continue;
    if (name.split("/").length > 2) {
      throw new ZipRefuse("This ZIP has nested folders. Open one level of subtitle files only.");
    }
    const data = await readLocal(bytes, view, localOffset, method, compressedSize);
    if (data.length > MAX_ENTRY_BYTES) {
      throw new ZipRefuse(`“${name}” is too large (limit 2 MB per file).`);
    }
    entries.push({ name, bytes: data });
  }
  return entries;
}

function needSize(value: number | undefined): number {
  if (value == null || !Number.isFinite(value) || value < 0 || value > MAX_ZIP_BYTES) {
    throw new ZipRefuse("This ZIP could not be read.");
  }
  return value;
}

async function readLocal(
  bytes: Uint8Array,
  view: DataView,
  offset: number,
  method: number,
  compressedSize: number,
): Promise<Uint8Array> {
  if (offset + 30 > bytes.length || view.getUint32(offset, true) !== 0x04034b50) {
    throw new ZipRefuse("This ZIP could not be read.");
  }
  const nameLength = view.getUint16(offset + 26, true);
  const extraLength = view.getUint16(offset + 28, true);
  const start = offset + 30 + nameLength + extraLength;
  const compressed = bytes.subarray(start, start + compressedSize);
  if (method === 0) return compressed;
  if (method === 8) return inflateRaw(compressed);
  throw new ZipRefuse("This ZIP uses a compression method that isn't supported. Unzip it and load the subtitle file.");
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const copy = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

function findEocd(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= start; i--) {
    if (bytes[i] !== 0x50 || bytes[i + 1] !== 0x4b || bytes[i + 2] !== 0x05 || bytes[i + 3] !== 0x06) continue;
    if (i + 22 > bytes.length) continue;
    const commentLength = view.getUint16(i + 20, true);
    if (i + 22 + commentLength > bytes.length) continue;
    const entryCount = view.getUint16(i + 10, true);
    const centralOffset = view.getUint32(i + 16, true);
    if (entryCount === 0 && centralOffset !== ZIP64_SENTINEL_32) return i;
    if (centralOffset === ZIP64_SENTINEL_32 || entryCount === ZIP64_SENTINEL_16) {
      if (hasZip64Locator(bytes, i)) return i;
      continue;
    }
    if (centralOffset + 4 > bytes.length) continue;
    if (view.getUint32(centralOffset, true) !== 0x02014b50) continue;
    return i;
  }
  return -1;
}

function hasZip64Locator(bytes: Uint8Array, eocd: number): boolean {
  if (eocd < 20) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getUint32(eocd - 20, true) === 0x07064b50;
}

/** ZIP64 end-of-central-directory, pointed at by the locator just before the classic record. */
function readZip64Central(bytes: Uint8Array, eocd: number): { count: number; offset: number } | null {
  if (!hasZip64Locator(bytes, eocd)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const loc = eocd - 20;
  const offset = readUint64(view, loc + 8);
  if (offset == null || offset + 56 > bytes.length) return null;
  if (view.getUint32(offset, true) !== 0x06064b50) return null;
  const count = readUint64(view, offset + 32);
  const central = readUint64(view, offset + 48);
  if (count == null || central == null) return null;
  return { count, offset: central };
}

/**
 * Extra field 0x0001. Only the 32-bit fields that were 0xFFFFFFFF are present,
 * in order: uncompressed size, compressed size, local header offset.
 */
function parseZip64Extra(
  extra: Uint8Array,
  flags: { uncompressed: boolean; compressed: boolean; offset: boolean },
): { uncompressed?: number; compressed?: number; offset?: number } {
  const view = new DataView(extra.buffer, extra.byteOffset, extra.byteLength);
  let i = 0;
  while (i + 4 <= extra.length) {
    const id = view.getUint16(i, true);
    const size = view.getUint16(i + 2, true);
    const start = i + 4;
    if (start + size > extra.length) break;
    if (id === 0x0001) {
      let cursor = start;
      const read = (): number | undefined => {
        if (cursor + 8 > start + size) return undefined;
        const value = readUint64(view, cursor);
        cursor += 8;
        return value;
      };
      const out: { uncompressed?: number; compressed?: number; offset?: number } = {};
      if (flags.uncompressed) out.uncompressed = read();
      if (flags.compressed) out.compressed = read();
      if (flags.offset) out.offset = read();
      return out;
    }
    i = start + size;
  }
  return {};
}

function readUint64(view: DataView, offset: number): number | undefined {
  const lo = view.getUint32(offset, true);
  const hi = view.getUint32(offset + 4, true);
  if (hi !== 0) return undefined;
  return lo;
}

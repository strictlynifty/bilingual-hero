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

export async function unzip(bytes: Uint8Array): Promise<ZipEntry[]> {
  if (bytes.length > MAX_ZIP_BYTES) {
    throw new ZipRefuse("This ZIP is too large (limit 8 MB).");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEocd(bytes);
  if (eocd < 0) throw new ZipRefuse("This ZIP could not be read.");
  const entryCount = view.getUint16(eocd + 10, true);
  const centralOffset = view.getUint32(eocd + 16, true);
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
    const compressedSize = view.getUint32(cursor + 20, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = new TextDecoder("utf-8").decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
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
    if (entryCount === 0) return i;
    if (centralOffset + 4 > bytes.length) continue;
    if (view.getUint32(centralOffset, true) !== 0x02014b50) continue;
    return i;
  }
  return -1;
}

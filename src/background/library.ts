import type { Cue, Detection, KeptMeta } from "../shared/types.ts";
import { episodeIdentity } from "../detect/detect.ts";
import { normalizeTitle } from "../detect/normalize.ts";

export interface KeptRecord extends KeptMeta {
  cues: Cue[];
  original: ArrayBuffer;
  identity: string;
}

const DB_NAME = "bilingual-hero";
const STORE = "files";

let opening: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      const store = db.objectStoreNames.contains(STORE)
        ? request.transaction!.objectStore(STORE)
        : db.createObjectStore(STORE, { keyPath: "id" });
      if (!store.indexNames.contains("identity")) store.createIndex("identity", "identity", { unique: false });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

async function txDone(tx: IDBTransaction): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function putKept(record: KeptRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE, "readwrite");
  tx.objectStore(STORE).put(record);
  await txDone(tx);
}

export async function getKept(id: string): Promise<KeptRecord | null> {
  const db = await openDb();
  const tx = db.transaction(STORE, "readonly");
  const request = tx.objectStore(STORE).get(id);
  const value = await new Promise<KeptRecord | undefined>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as KeptRecord | undefined);
    request.onerror = () => reject(request.error);
  });
  return value ?? null;
}

export async function allKept(): Promise<KeptRecord[]> {
  const db = await openDb();
  const tx = db.transaction(STORE, "readonly");
  const request = tx.objectStore(STORE).getAll();
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve((request.result as KeptRecord[]) ?? []);
    request.onerror = () => reject(request.error);
  });
}

export async function deleteKept(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE, "readwrite");
  tx.objectStore(STORE).delete(id);
  await txDone(tx);
}

export async function clearKept(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE, "readwrite");
  tx.objectStore(STORE).clear();
  await txDone(tx);
}

export function keptIdentity(detection: Pick<Detection, "title" | "season" | "episode" | "kind">, language: string): string {
  return episodeIdentity(detection, language);
}

export async function findKept(detection: Detection, language: string): Promise<KeptRecord | null> {
  const identity = keptIdentity(detection, language);
  const db = await openDb();
  const tx = db.transaction(STORE, "readonly");
  const request = tx.objectStore(STORE).index("identity").getAll(identity);
  const matches = await new Promise<KeptRecord[]>((resolve, reject) => {
    request.onsuccess = () => resolve((request.result as KeptRecord[]) ?? []);
    request.onerror = () => reject(request.error);
  });
  const sameLanguage = matches.filter((row) => row.language === language);
  const translated = sameLanguage.filter((row) => row.translated);
  const pool = translated.length ? translated : sameLanguage;
  pool.sort((a, b) => b.createdAt - a.createdAt);
  return pool[0] ?? null;
}

/** Exact title, not a prefix. "Dune" does not match "Dune: Part Two". */
export function savedTitlesMatch(a: string, b: string): boolean {
  const left = normalizeTitle(a);
  const right = normalizeTitle(b);
  return Boolean(left) && left === right;
}

export function savedEpisodeMatch(
  row: Pick<KeptRecord, "language" | "season" | "episode" | "title" | "kind" | "year">,
  detection: Pick<Detection, "title" | "season" | "episode" | "kind" | "year">,
  language: string,
): boolean {
  if (row.language !== language) return false;
  if ((row.season ?? null) !== (detection.season ?? null)) return false;
  if ((row.episode ?? null) !== (detection.episode ?? null)) return false;
  if (row.year != null && detection.year != null && row.year !== detection.year) return false;
  if (detection.kind !== "unknown" && row.kind && row.kind !== detection.kind) return false;
  return savedTitlesMatch(row.title, detection.title);
}

export function savedFileMatch(
  row: Pick<KeptRecord, "hostKey" | "source" | "fileName" | "release" | "language">,
  result: { key: string; source: string; fileName: string; release: string },
  language?: string,
): boolean {
  if (language && row.language !== language) return false;
  if (result.key && row.hostKey === result.key) return true;
  return row.source === result.source && row.fileName === result.fileName && row.release === result.release;
}

/** Saved file for this episode. Exact identity first, then the same title, season, and episode. */
export async function findKeptForEpisode(detection: Detection, language: string): Promise<KeptRecord | null> {
  const direct = await findKept(detection, language);
  if (direct && savedEpisodeMatch(direct, detection, language)) return direct;
  const rows = await allKept();
  const matches = rows.filter((row) => savedEpisodeMatch(row, detection, language));
  matches.sort((a, b) => b.createdAt - a.createdAt);
  return matches[0] ?? null;
}

/** The chosen listed file only. Never the file already showing for this episode. */
export async function findKeptForFile(
  result: { key: string; source: string; fileName: string; release: string },
  language: string,
): Promise<KeptRecord | null> {
  const rows = await allKept();
  const match = rows.find((row) => savedFileMatch(row, result, language)) ?? null;
  if (match && result.key && !match.hostKey && match.fileName === result.fileName && match.release === result.release) {
    match.hostKey = result.key;
    await putKept(match);
  }
  return match;
}

export async function findKeptByHostKey(hostKey: string): Promise<KeptRecord | null> {
  if (!hostKey) return null;
  const rows = await allKept();
  const matches = rows.filter((row) => row.hostKey === hostKey);
  matches.sort((a, b) => b.createdAt - a.createdAt);
  return matches[0] ?? null;
}

export async function libraryUsage(): Promise<{ bytes: number; count: number }> {
  const rows = await allKept();
  return {
    count: rows.length,
    bytes: rows.reduce((sum, row) => sum + (row.bytes || 0), 0),
  };
}

export async function fileId(bytes: ArrayBuffer, identity: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 24)}:${identity}`;
}

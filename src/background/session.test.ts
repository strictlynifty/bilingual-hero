import assert from "node:assert/strict";
import { test } from "node:test";
import type { Detection } from "../shared/types.ts";
import type { OverlayPayload } from "../shared/messages.ts";

const WATCH = "https://www.netflix.com/watch/80002479?trackId=1";
const WATCH_TRACKING = "https://www.netflix.com/watch/80002479?trackId=2";
const NEXT = "https://www.netflix.com/watch/80002480";
const COOKIE = "First Party Site Performance and Functionality Cookies";
const SUBDL_ERROR = "Add your free SubDL key in Options.";
const SRT = "1\n00:00:01,000 --> 00:00:03,000\nBy order of the Peaky Blinders.\n\n";

const tabs = new Map<number, { url: string; title: string }>();
const calls: string[] = [];
const storage: Record<string, unknown> = {};
let listener: ((message: Record<string, unknown>, sender: unknown, sendResponse: (value: unknown) => void) => void) | null = null;

function installBrowser(): void {
  (globalThis as { browser?: unknown }).browser = {
    runtime: {
      onMessage: { addListener(fn: typeof listener) { listener = fn; } },
      getURL: () => "chrome-extension://test/",
    },
    storage: {
      local: {
        async get(key: string) { return key in storage ? { [key]: storage[key] } : {}; },
        async set(items: Record<string, unknown>) { Object.assign(storage, items); },
      },
    },
    tabs: {
      async get(id: number) {
        const tab = tabs.get(id);
        if (!tab) throw new Error(`No tab ${id}`);
        return { id, url: tab.url, title: tab.title };
      },
      async query() { return []; },
      async sendMessage() { return undefined; },
    },
    commands: { onCommand: { addListener() {} } },
    downloads: { async download() { return 1; } },
    scripting: { async executeScript() { return []; } },
  };
}

function installIndexedDb(): void {
  type Row = Record<string, unknown>;
  const databases = new Map<string, Map<string, Map<string, Row>>>();
  const indexes = new Map<string, Map<string, string>>();

  function rows(dbName: string, storeName: string): Map<string, Row> {
    let db = databases.get(dbName);
    if (!db) {
      db = new Map();
      databases.set(dbName, db);
    }
    let store = db.get(storeName);
    if (!store) {
      store = new Map();
      db.set(storeName, store);
    }
    return store;
  }

  function indexMap(dbName: string, storeName: string): Map<string, string> {
    const key = `${dbName}\0${storeName}`;
    let map = indexes.get(key);
    if (!map) {
      map = new Map();
      indexes.set(key, map);
    }
    return map;
  }

  function request(result: unknown) {
    const req = { result, error: null as unknown, onsuccess: null as null | (() => void), onerror: null as null | (() => void) };
    queueMicrotask(() => req.onsuccess?.());
    return req;
  }

  function makeStore(dbName: string, storeName: string) {
    const data = rows(dbName, storeName);
    const meta = indexMap(dbName, storeName);
    return {
      indexNames: { contains: (name: string) => meta.has(name) },
      createIndex(name: string, keyPath: string) { meta.set(name, keyPath); },
      put(value: Row) { data.set(String(value.id), value); },
      get(id: string) { return request(data.get(String(id))); },
      getAll() { return request([...data.values()]); },
      delete(id: string) { data.delete(String(id)); },
      clear() { data.clear(); },
      index(name: string) {
        const path = meta.get(name) ?? name;
        return {
          getAll(key: unknown) { return request([...data.values()].filter((row) => row[path] === key)); },
        };
      },
    };
  }

  (globalThis as { indexedDB?: unknown }).indexedDB = {
    open(name: string) {
      const db = {
        objectStoreNames: { contains: (storeName: string) => databases.get(name)?.has(storeName) ?? false },
        createObjectStore(storeName: string) {
          rows(name, storeName);
          return makeStore(name, storeName);
        },
        transaction(storeName: string) {
          return {
            error: null,
            objectStore: () => makeStore(name, storeName),
            set oncomplete(fn: () => void) { queueMicrotask(fn); },
            set onerror(_fn: () => void) { /* unused */ },
            set onabort(_fn: () => void) { /* unused */ },
          };
        },
      };
      const req = {
        result: db,
        error: null,
        transaction: { objectStore: (storeName: string) => makeStore(name, storeName) },
        onsuccess: null as null | (() => void),
        onerror: null as null | (() => void),
        onupgradeneeded: null as null | (() => void),
      };
      queueMicrotask(() => {
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function installFetch(): void {
  (globalThis as { fetch?: typeof fetch }).fetch = async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.includes("subdl.com")) return json({ status: false, error: "unused" }, 400);
    if (url.includes("/api/v1/subtitles")) {
      const query = new URL(url).searchParams.get("query") ?? "";
      if (/peaky blinders/i.test(query)) {
        return json({
          data: [{
            attributes: {
              language: "ja",
              download_count: 80,
              hearing_impaired: false,
              machine_translated: false,
              ai_translated: false,
              release: "Peaky Blinders JA",
              url: "https://www.opensubtitles.com/en/subtitles/101",
              files: [{ file_id: 101, file_name: "Peaky.Blinders.ja.srt" }],
              feature_details: { title: "Peaky Blinders", movie_name: "Peaky Blinders", parent_title: "Peaky Blinders" },
            },
          }],
        });
      }
      return json({ data: [] });
    }
    if (url.includes("/api/v1/download")) {
      return json({ link: "https://dl.example/peaky.srt", file_name: "Peaky.Blinders.ja.srt", remaining: 19 });
    }
    if (url.includes("dl.example")) return new Response(SRT, { status: 200 });
    return json({});
  };
}

function detection(pageUrl: string, title: string, ask = true): Detection {
  return {
    site: "movie",
    hostname: "netflix.com",
    pageUrl,
    kind: "movie",
    title,
    confidence: ask ? "low" : "high",
    ask,
    reasons: [ask ? "Is this the right title?" : "Title confirmed."],
    sources: { page: title || undefined },
  };
}

function send(tabId: number, message: Record<string, unknown>): Promise<OverlayPayload> {
  const tab = tabs.get(tabId);
  return new Promise((resolve, reject) => {
    if (!listener) {
      reject(new Error("The background listener is not registered."));
      return;
    }
    listener(message, { tab: { id: tabId, url: tab?.url ?? "" }, frameId: 0, url: tab?.url ?? "" }, (value) => {
      resolve(value as OverlayPayload);
    });
  });
}

function pageUpdate(tabId: number, pageUrl: string, title: string): Promise<OverlayPayload> {
  return send(tabId, {
    type: "page-update",
    detection: detection(pageUrl, title, true),
    tracks: [],
    hasVideo: true,
    watchLike: true,
    playingLong: true,
    frameOrigins: [],
  });
}

installBrowser();
installIndexedDb();
installFetch();

const { setAppKeyForTests, setSettings, setSecrets } = await import("./store.ts");
setAppKeyForTests("local-test-app-key");
await setSettings({ read: "ja" });
await setSecrets({
  osToken: "token",
  osTokenAt: Date.now(),
  osRemaining: 20,
  osAllowed: 20,
  osUsername: "host",
  subdlKey: "",
});
await import("./main.ts");

test("a confirmed OpenSubtitles load survives a cookie-title rescan and never asks SubDL", async () => {
  tabs.set(7, { url: WATCH, title: "Netflix" });
  const asking = await pageUpdate(7, WATCH, COOKIE);
  assert.equal(asking.action, "confirm", JSON.stringify({ action: asking.action, error: asking.error, title: asking.detection?.title }));
  assert.equal(asking.detection?.title, COOKIE);

  const loaded = await send(7, {
    type: "confirm",
    tabId: 7,
    body: { title: "Peaky Blinders", kind: "movie", episodeOffset: 0 },
  });
  assert.equal(loaded.action, "render", JSON.stringify({ action: loaded.action, error: loaded.error, title: loaded.detection?.title, notice: loaded.notice }));
  assert.equal(loaded.detection?.title, "Peaky Blinders");
  assert.equal(loaded.flash?.text, "Japanese subtitles loaded for Peaky Blinders.");
  assert.ok((loaded.cues?.length ?? 0) > 0);
  assert.match(loaded.cues?.[0]?.text ?? "", /Peaky Blinders/);
  assert.ok((loaded.results?.length ?? 0) > 0);
  assert.ok(loaded.results?.every((row) => row.source === "opensubtitles"));
  assert.equal(loaded.results?.some((row) => row.source === "subdl"), false);
  assert.equal(loaded.error, undefined);
  assert.equal(JSON.stringify(loaded).includes(SUBDL_ERROR), false);
  assert.equal(calls.some((url) => url.includes("subdl.com")), false);
  const resultKeys = loaded.results?.map((row) => row.key);

  const before = calls.length;
  tabs.set(7, { url: WATCH_TRACKING, title: "Netflix" });
  const again = await pageUpdate(7, WATCH_TRACKING, COOKIE);
  assert.equal(again.action, "render", JSON.stringify({ action: again.action, error: again.error, title: again.detection?.title }));
  assert.equal(again.detection?.title, "Peaky Blinders");
  assert.notEqual(again.detection?.title, "");
  assert.deepEqual(again.results?.map((row) => row.key), resultKeys);
  assert.ok((again.results?.length ?? 0) > 0);
  assert.match(again.cues?.[0]?.text ?? "", /Peaky Blinders/);
  assert.equal(again.error, undefined);
  assert.equal(JSON.stringify(again).includes(SUBDL_ERROR), false);
  assert.equal(calls.length, before, calls.slice(before).join("\n"));
  assert.equal(calls.some((url) => /functionality|subdl\.com/i.test(url)), false);

  const different = await pageUpdate(7, WATCH_TRACKING, "Some Other Show");
  assert.equal(different.action, "render");
  assert.equal(different.detection?.title, "Peaky Blinders");
  assert.deepEqual(different.results?.map((row) => row.key), resultKeys);
  assert.equal(different.error, undefined);

  tabs.set(7, { url: NEXT, title: "Netflix" });
  const moved = await pageUpdate(7, NEXT, "Bridgerton");
  assert.equal(moved.action, "confirm", JSON.stringify({ action: moved.action, error: moved.error, title: moved.detection?.title }));
  assert.equal(moved.detection?.title, "Bridgerton");
  assert.notEqual(moved.detection?.title, "Peaky Blinders");
  assert.equal(moved.cues, undefined);
  assert.equal(JSON.stringify(moved).includes(SUBDL_ERROR), false);
});

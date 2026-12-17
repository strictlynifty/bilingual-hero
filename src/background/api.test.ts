import assert from "node:assert/strict";
import { test } from "node:test";

// In-memory stand-in for the extension storage API, so api.ts can run under node.
const store: Record<string, unknown> = {};
(globalThis as unknown as { browser: unknown }).browser = {
  runtime: {},
  storage: {
    local: {
      async get(key: string) { return key in store ? { [key]: store[key] } : {}; },
      async set(items: Record<string, unknown>) { Object.assign(store, items); },
    },
  },
};

const { setAppKeyForTests } = await import("./store.ts");
setAppKeyForTests("local-test-app-key");
const { loginOpenSubtitles, downloadOpenSubtitles, downloadSubdl, searchOpenSubtitles, searchSubdl, HostFailure } = await import("./api.ts");
const { fileExtension, safeFileName } = await import("../parser/to-srt.ts");

interface Call { url: string; method: string; headers: Record<string, string>; body?: string }
const calls: Call[] = [];

function mockFetch(reply: (url: string) => { status: number; body: unknown }) {
  calls.length = 0;
  (globalThis as unknown as { fetch: unknown }).fetch = async (input: string, init: RequestInit = {}) => {
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries((init.headers ?? {}) as Record<string, string>)) headers[k.toLowerCase()] = v;
    calls.push({ url: String(input), method: init.method ?? "GET", headers, body: init.body as string | undefined });
    const r = reply(String(input));
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
  };
}

test("OpenSubtitles login sends the JSON body labelled as application/json", async () => {
  mockFetch(() => ({ status: 200, body: { token: "t", user: { allowed_downloads: 20 }, base_url: "api.opensubtitles.com" } }));
  await loginOpenSubtitles("someone", "secret");
  const login = calls.find((c) => c.url.endsWith("/api/v1/login"));
  assert.ok(login, "login request was sent");
  assert.equal(login.method, "POST");
  assert.equal(login.headers["content-type"], "application/json");
  assert.deepEqual(JSON.parse(login.body ?? "{}"), { username: "someone", password: "secret" });
  const user = calls.find((c) => c.url.endsWith("/api/v1/infos/user"));
  if (user) assert.equal(user.headers["content-type"], undefined, "GET requests carry no Content-Type");
});

test("a rejected login names the username or password, and reminds about the username", async () => {
  mockFetch(() => ({ status: 401, body: { message: "invalid username/password", status: 401 } }));
  await assert.rejects(loginOpenSubtitles("someone", "wrong"), (error: unknown) => {
    assert.ok(error instanceof HostFailure);
    assert.equal(error.status, 401);
    assert.equal(error.message, "OpenSubtitles didn't accept that username or password. Use your OpenSubtitles username, not your email.");
    return true;
  });
});

test("OpenSubtitles download keeps Content-Type application/json and the generic 401 line", async () => {
  mockFetch(() => ({ status: 401, body: {} }));
  await assert.rejects(downloadOpenSubtitles(1), (error: unknown) => {
    assert.ok(error instanceof HostFailure);
    assert.equal(error.message, "Sign in to OpenSubtitles in Options. The password is not saved.");
    return true;
  });
  const dl = calls.find((c) => c.url.endsWith("/api/v1/download"));
  assert.ok(dl);
  assert.equal(dl.method, "POST");
  assert.equal(dl.headers["content-type"], "application/json");
});

test("OpenSubtitles search is a GET without Content-Type", async () => {
  mockFetch(() => ({ status: 200, body: { data: [] } }));
  await searchOpenSubtitles({ title: "Example", kind: "movie", read: "en", fallbacks: [], hearingImpaired: "exclude" });
  const search = calls.find((c) => c.url.includes("/api/v1/subtitles"));
  assert.ok(search);
  assert.equal(search.method, "GET");
  assert.equal(search.headers["content-type"], undefined);
  assert.equal(new URL(search.url).searchParams.get("query"), "Example");
  assert.equal(search.url.toLowerCase().includes("tmdb"), false);
  assert.equal(search.url.includes("themoviedb"), false);
});

test("a SubDL download URL keeps the api key out of the file name and the saved name", async () => {
  const secret = "SECRET123";
  const zipUrl = `https://dl.subdl.com/subtitle/sd/breaking-bad.zip?api_key=${secret}#part`;
  (globalThis as unknown as { fetch: unknown }).fetch = async () => new Response(new Uint8Array([80, 75, 3, 4]), { status: 200 });
  const downloaded = await downloadSubdl(zipUrl);
  assert.equal(downloaded.fileName, "breaking-bad.zip");
  assert.equal(downloaded.fileName.includes(secret), false);
  assert.equal(downloaded.fileName.includes("api_key"), false);
  assert.equal(downloaded.fileName.includes("?"), false);
  assert.equal(downloaded.fileName.includes("#"), false);
  const poisoned = `breaking-bad.zip?api_key=${secret}#part`;
  const saved = safeFileName("Breaking Bad", 1, 1, "es", fileExtension(poisoned, "zip"));
  assert.equal(saved, "Breaking Bad S01E01 [es].zip");
  assert.equal(saved.includes(secret), false);
  assert.equal(saved.includes("api_key"), false);
  assert.equal(saved.includes("?"), false);
  assert.equal(saved.includes("#"), false);
});

test("SubDL search sends the season and drops other seasons of the same episode", async () => {
  store.secrets = { subdlKey: "local-test-subdl-key" };
  try {
    mockFetch((url) => {
      if (!url.includes("api.subdl.com")) return { status: 404, body: {} };
      return {
        status: 200,
        body: {
          subtitles: [
            { release_name: "Breaking Bad S01E01 Pilot", url: "/s1e1.zip", season: 1, episode: 1 },
            { release_name: "Breaking Bad S02E01", url: "/s2e1.zip", season: 2, episode: 1 },
            { release_name: "Breaking Bad S05E01", url: "/s5e1.zip", season: 5, episode: 1 },
            { release_name: "Breaking Bad S01 Complete", url: "/s1pack.zip", season: 1, full_season: true },
          ],
        },
      };
    });
    const results = await searchSubdl({ title: "Breaking Bad", season: 1, episode: 1, kind: "episode", read: "es", fallbacks: [] });
    const search = calls.find((call) => call.url.includes("api.subdl.com"));
    assert.ok(search);
    assert.equal(new URL(search.url).searchParams.get("season_number"), "1");
    assert.equal(new URL(search.url).searchParams.get("film_name"), "Breaking Bad");
    assert.deepEqual(results.map((row) => row.release), ["Breaking Bad S01E01 Pilot", "Breaking Bad S01 Complete"]);
    mockFetch(() => ({ status: 200, body: { subtitles: [] } }));
    await searchSubdl({ title: "A Movie", kind: "movie", read: "en", fallbacks: [] });
    const movieSearch = calls.find((call) => call.url.includes("api.subdl.com"));
    assert.ok(movieSearch);
    assert.equal(new URL(movieSearch.url).searchParams.get("season_number"), null);
    assert.equal(new URL(movieSearch.url).searchParams.get("type"), "movie");
  } finally {
    delete store.secrets;
  }
});

test("a saved app-key override does not replace the built-in key", async () => {
  setAppKeyForTests(undefined);
  store.secrets = { appKeyOverride: "someone-typed-this" };
  try {
    mockFetch(() => ({ status: 200, body: {} }));
    await assert.rejects(loginOpenSubtitles("someone", "secret"), (error: unknown) => {
      assert.ok(error instanceof HostFailure);
      assert.match((error as Error).message, /no OpenSubtitles app key/);
      return true;
    });
    assert.equal(calls.length, 0);
  } finally {
    delete store.secrets;
    setAppKeyForTests("local-test-app-key");
  }
});

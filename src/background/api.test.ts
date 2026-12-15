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
const { loginOpenSubtitles, downloadOpenSubtitles, searchOpenSubtitles, HostFailure } = await import("./api.ts");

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

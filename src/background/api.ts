import { isPlaceholderKey, USER_AGENT } from "../config/keys.ts";
import { friendlyHostMessage } from "../hosts/host-message.ts";
import type { HostResult } from "../shared/types.ts";
import { opensubtitlesLanguageList, subdlLanguageList } from "../hosts/languages.ts";
import { parseOpenSubtitlesDownload, parseOpenSubtitlesLogin, parseOpenSubtitlesSearch, parseOpenSubtitlesUser } from "../hosts/opensubtitles.ts";
import { parseSubdlSearch, subdlDownloadUrl } from "../hosts/subdl.ts";
import { getSecrets, opensubtitlesAppKey, setSecrets } from "./store.ts";

const MAX_BYTES = 8 * 1024 * 1024;

export class HostFailure extends Error {
  quotaExhausted: boolean;
  status: number;
  constructor(message: string, status = 0, quotaExhausted = false) {
    super(message);
    this.status = status;
    this.quotaExhausted = quotaExhausted;
  }
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { message: text.slice(0, 180) };
  }
}

export async function loginOpenSubtitles(username: string, password: string): Promise<void> {
  const key = await opensubtitlesAppKey();
  if (isPlaceholderKey(key)) {
    throw new HostFailure("This build has no OpenSubtitles app key. A release package adds it at build time.");
  }
  const response = await fetch("https://api.opensubtitles.com/api/v1/login", {
    method: "POST",
    headers: { ...osHeaders(key), "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const body = await readJson(response);
  if (!response.ok) {
    throw new HostFailure(openSubtitlesError(body, response.status, "login"), response.status);
  }
  const parsed = parseOpenSubtitlesLogin(body);
  if (!parsed.token) throw new HostFailure("OpenSubtitles did not return a sign-in token.");
  await setSecrets({
    osToken: parsed.token,
    osTokenAt: Date.now(),
    osBaseUrl: parsed.baseUrl || "api.opensubtitles.com",
    osUsername: username,
    osAllowed: parsed.allowed,
  });
  await refreshOpenSubtitlesUser();
}

export async function logoutOpenSubtitles(): Promise<void> {
  const secrets = await getSecrets();
  const key = await opensubtitlesAppKey();
  if (secrets.osToken && !isPlaceholderKey(key)) {
    const host = secrets.osBaseUrl || "api.opensubtitles.com";
    await fetch(`https://${host}/api/v1/logout`, {
      method: "DELETE",
      headers: { ...osHeaders(key), Authorization: `Bearer ${secrets.osToken}` },
    }).catch(() => undefined);
  }
  await setSecrets({
    osToken: undefined,
    osTokenAt: undefined,
    osBaseUrl: undefined,
    osUsername: undefined,
    osRemaining: undefined,
    osResetUtc: undefined,
    osAllowed: undefined,
  });
}

export async function refreshOpenSubtitlesUser(): Promise<void> {
  const secrets = await getSecrets();
  if (!secrets.osToken) return;
  if (secrets.osTokenAt && Date.now() - secrets.osTokenAt > 23 * 60 * 60 * 1000) {
    await setSecrets({ osToken: undefined, osRemaining: undefined });
    return;
  }
  const key = await opensubtitlesAppKey();
  const host = secrets.osBaseUrl || "api.opensubtitles.com";
  const response = await fetch(`https://${host}/api/v1/infos/user`, {
    headers: { ...osHeaders(key), Authorization: `Bearer ${secrets.osToken}` },
  });
  if (response.status === 401) {
    await setSecrets({ osToken: undefined });
    return;
  }
  if (!response.ok) return;
  const parsed = parseOpenSubtitlesUser(await readJson(response));
  await setSecrets({
    osRemaining: parsed.remaining,
    osAllowed: parsed.allowed ?? secrets.osAllowed,
  });
}

export async function searchOpenSubtitles(input: {
  title: string;
  year?: number;
  season?: number;
  episode?: number;
  kind: "movie" | "episode" | "unknown";
  read: string;
  fallbacks: string[];
  hearingImpaired: "exclude" | "include" | "only";
}): Promise<HostResult[]> {
  const key = await opensubtitlesAppKey();
  if (isPlaceholderKey(key)) {
    throw new HostFailure("This build has no OpenSubtitles app key. A release package adds it at build time.");
  }
  const secrets = await getSecrets();
  const params = new URLSearchParams();
  const languages = opensubtitlesLanguageList(input.read, input.fallbacks);
  if (languages) params.set("languages", languages);
  params.set("hearing_impaired", input.hearingImpaired);
  params.set("machine_translated", "exclude");
  params.set("query", input.title);
  if (input.kind === "movie") params.set("type", "movie");
  if (input.kind === "episode") params.set("type", "episode");
  if (input.season != null) params.set("season_number", String(input.season));
  if (input.episode != null) params.set("episode_number", String(input.episode));
  if (input.year) params.set("year", String(input.year));
  const host = secrets.osBaseUrl || "api.opensubtitles.com";
  const headers = osHeaders(key);
  if (secrets.osToken) headers.Authorization = `Bearer ${secrets.osToken}`;
  const response = await fetch(`https://${host}/api/v1/subtitles?${params.toString()}`, { headers });
  const body = await readJson(response);
  if (!response.ok) throw new HostFailure(openSubtitlesError(body, response.status), response.status, response.status === 406);
  return parseOpenSubtitlesSearch(body);
}

export async function downloadOpenSubtitles(fileId: number): Promise<{ bytes: Uint8Array; fileName: string }> {
  const key = await opensubtitlesAppKey();
  const secrets = await getSecrets();
  if (isPlaceholderKey(key)) {
    throw new HostFailure("This build has no OpenSubtitles app key. A release package adds it at build time.");
  }
  const host = secrets.osBaseUrl || "api.opensubtitles.com";
  const headers: Record<string, string> = {
    ...osHeaders(key),
    "Content-Type": "application/json",
  };
  if (secrets.osToken) headers.Authorization = `Bearer ${secrets.osToken}`;
  const response = await fetch(`https://${host}/api/v1/download`, {
    method: "POST",
    headers,
    body: JSON.stringify({ file_id: fileId }),
  });
  const body = await readJson(response);
  const parsed = parseOpenSubtitlesDownload(body);
  if (!response.ok || !parsed.link) {
    const quota = response.status === 406 || parsed.remaining === 0;
    throw new HostFailure(openSubtitlesError(body, response.status) || "OpenSubtitles download failed.", response.status, quota);
  }
  await setSecrets({
    osRemaining: parsed.remaining,
    osResetUtc: parsed.resetTimeUtc,
  });
  const file = await fetchBytes(parsed.link);
  return { bytes: file, fileName: parsed.fileName || "subtitle.srt" };
}

export async function searchSubdl(input: {
  title: string;
  season?: number;
  episode?: number;
  kind: "movie" | "episode" | "unknown";
  read: string;
  fallbacks: string[];
}): Promise<HostResult[]> {
  const secrets = await getSecrets();
  const apiKey = secrets.subdlKey?.trim();
  if (!apiKey) throw new HostFailure("Add your free SubDL key in Options.");
  const params = new URLSearchParams();
  params.set("api_key", apiKey);
  params.set("film_name", input.title);
  params.set("type", input.kind === "movie" ? "movie" : "tv");
  // Season narrows a multi-season show. The episode filter stays off, because SubDL then hides the episode file and returns only a pack.
  if (typeof input.season === "number" && Number.isFinite(input.season)) params.set("season_number", String(input.season));
  params.set("subs_per_page", "30");
  const languages = subdlLanguageList(input.read, input.fallbacks);
  if (languages) params.set("languages", languages);
  const response = await fetch(`https://api.subdl.com/api/v1/subtitles?${params.toString()}`);
  const body = await readJson(response);
  if (!response.ok || (body as { status?: boolean }).status === false) {
    const message = String((body as { error?: string; message?: string }).error || (body as { message?: string }).message || "SubDL search failed.");
    throw new HostFailure(message, response.status, /limit|quota|download/i.test(message));
  }
  return parseSubdlSearch(body, input.episode, input.season);
}

export async function downloadSubdl(path: string): Promise<{ bytes: Uint8Array; fileName: string }> {
  const url = subdlDownloadUrl(path);
  const bytes = await fetchBytes(url);
  let name = "subtitle.zip";
  try {
    const leaf = new URL(url).pathname.split("/").pop() || "";
    const decoded = decodeURIComponent(leaf).split(/[?#]/)[0].replace(/[<>:"/\\|?*\u0000-\u001f]/g, "").trim();
    if (decoded) name = decoded;
  } catch { /* the pathname was not a file name */ }
  return { bytes, fileName: name };
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    let host = url;
    try { host = new URL(url).host; } catch { /* keep raw */ }
    throw new HostFailure(`Couldn't download the subtitle file from ${host}.`, response.status);
  }
  const length = Number(response.headers.get("content-length") || "0");
  if (length > MAX_BYTES) throw new HostFailure("That subtitle file is larger than 8 MB, so it was not saved.");
  const buffer = new Uint8Array(await response.arrayBuffer());
  if (buffer.byteLength > MAX_BYTES) throw new HostFailure("That subtitle file is larger than 8 MB, so it was not saved.");
  return buffer;
}

function osHeaders(key: string): Record<string, string> {
  return {
    "Api-Key": key,
    "User-Agent": USER_AGENT,
    Accept: "application/json",
  };
}

function openSubtitlesError(body: unknown, status: number, call?: "login"): string {
  const message = (body as { message?: string }).message;
  if (status === 401 && call === "login") {
    return "OpenSubtitles didn't accept that username or password. Use your OpenSubtitles username, not your email.";
  }
  if (status === 401) return "Sign in to OpenSubtitles in Options. The password is not saved.";
  if (status === 406) return "OpenSubtitles has no downloads left right now.";
  if (status === 429) return "OpenSubtitles asked us to slow down. Try again in a few seconds.";
  if (message && !/api[_-]?key|token|password/i.test(message)) return friendlyHostMessage(message);
  return `OpenSubtitles returned status ${status}.`;
}

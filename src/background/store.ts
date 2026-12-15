import { isPlaceholderKey, OPENSUBTITLES_APP_KEY } from "../config/keys.ts";
import { browserApi } from "../platform/browser.ts";
import { DEFAULT_SETTINGS } from "../shared/defaults.ts";
import type { SeriesMemory, Settings } from "../shared/types.ts";

const SETTINGS = "settings";
const SECRETS = "secrets";
const SERIES = "series";

export interface Secrets {
  subdlKey?: string;
  osToken?: string;
  osTokenAt?: number;
  osBaseUrl?: string;
  osUsername?: string;
  osRemaining?: number;
  osResetUtc?: string;
  osAllowed?: number;
}

export async function getSettings(): Promise<Settings> {
  const stored = await browserApi().storage.local.get(SETTINGS);
  const value = stored[SETTINGS] as Partial<Settings> | undefined;
  return {
    ...DEFAULT_SETTINGS,
    ...value,
    style: { ...DEFAULT_SETTINGS.style, ...value?.style },
    streamStyle: { ...DEFAULT_SETTINGS.streamStyle, ...value?.streamStyle },
    fallbacks: value?.fallbacks ?? [],
  };
}

export async function setSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await getSettings();
  const next: Settings = {
    ...current,
    ...patch,
    style: patch.style ? { ...current.style, ...patch.style } : current.style,
    streamStyle: patch.streamStyle ? { ...current.streamStyle, ...patch.streamStyle } : current.streamStyle,
    fallbacks: patch.fallbacks ?? current.fallbacks,
  };
  await browserApi().storage.local.set({ [SETTINGS]: next });
  return next;
}

export async function getSecrets(): Promise<Secrets> {
  const stored = await browserApi().storage.local.get(SECRETS);
  return (stored[SECRETS] as Secrets) ?? {};
}

export async function setSecrets(patch: Partial<Secrets>): Promise<Secrets> {
  const next = { ...(await getSecrets()), ...patch };
  await browserApi().storage.local.set({ [SECRETS]: next });
  return next;
}

/** Node tests set this. A saved Options value cannot replace the built-in key. */
let testAppKey: string | undefined;

export function setAppKeyForTests(key: string | undefined): void {
  testAppKey = key;
}

export async function opensubtitlesAppKey(): Promise<string> {
  if (testAppKey) return testAppKey;
  return OPENSUBTITLES_APP_KEY;
}

export function keyState(value: string): "built-in" | "missing" {
  if (!isPlaceholderKey(value)) return "built-in";
  return "missing";
}

export async function getSeries(key: string): Promise<SeriesMemory | null> {
  const stored = await browserApi().storage.local.get(SERIES);
  const all = (stored[SERIES] as Record<string, SeriesMemory>) ?? {};
  return all[key] ?? null;
}

export async function putSeries(key: string, memory: SeriesMemory): Promise<void> {
  const stored = await browserApi().storage.local.get(SERIES);
  const all = (stored[SERIES] as Record<string, SeriesMemory>) ?? {};
  all[key] = memory;
  await browserApi().storage.local.set({ [SERIES]: all });
}

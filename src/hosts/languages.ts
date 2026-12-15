export interface LanguageOption {
  code: string;
  label: string;
  opensubtitles: string;
  subdl: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: "en", label: "English", opensubtitles: "en", subdl: "EN" },
  { code: "es", label: "Spanish", opensubtitles: "es", subdl: "ES" },
  { code: "es-419", label: "Spanish (Latin America)", opensubtitles: "es", subdl: "ES" },
  { code: "es-ES", label: "Spanish (Spain)", opensubtitles: "es", subdl: "ES" },
  { code: "nl", label: "Dutch", opensubtitles: "nl", subdl: "NL" },
  { code: "pt-BR", label: "Portuguese (Brazil)", opensubtitles: "pt-br", subdl: "PT" },
  { code: "pt-PT", label: "Portuguese (Portugal)", opensubtitles: "pt-pt", subdl: "PT" },
  { code: "ja", label: "Japanese", opensubtitles: "ja", subdl: "JA" },
  { code: "fr", label: "French", opensubtitles: "fr", subdl: "FR" },
  { code: "de", label: "German", opensubtitles: "de", subdl: "DE" },
  { code: "it", label: "Italian", opensubtitles: "it", subdl: "IT" },
  { code: "pl", label: "Polish", opensubtitles: "pl", subdl: "PL" },
  { code: "ko", label: "Korean", opensubtitles: "ko", subdl: "KO" },
  { code: "zh", label: "Chinese", opensubtitles: "zh-cn", subdl: "ZH" },
  { code: "ar", label: "Arabic", opensubtitles: "ar", subdl: "AR" },
];

export function languageOption(code: string): LanguageOption | undefined {
  return LANGUAGES.find((item) => item.code === code);
}

export function languageLabel(code: string): string {
  return languageOption(code)?.label ?? (code || "Unknown");
}

/** True when a player track language is the one the group is reading. */
export function trackMatchesRead(trackLanguage: string, read: string): boolean {
  const track = trackLanguage.toLowerCase().replace(/_/g, "-");
  const wanted = read.toLowerCase();
  if (!track || !wanted) return false;
  if (track === wanted) return true;
  const trackBase = track.split("-")[0];
  const wantedBase = wanted.split("-")[0];
  if (wanted === "es-419" || wanted === "es-es" || wanted === "es") {
    return trackBase === "es" || track === "spa";
  }
  if (wantedBase === "pt") return trackBase === "pt" || track === "por";
  if (wantedBase === "zh") return trackBase === "zh" || track.startsWith("zh");
  return trackBase === wantedBase || track === iso3(wantedBase);
}

function iso3(base: string): string {
  const map: Record<string, string> = { en: "eng", es: "spa", nl: "nld", nl2: "dut", ja: "jpn", fr: "fra", de: "deu", pt: "por", ko: "kor", ar: "ara", it: "ita", pl: "pol" };
  return map[base] ?? base;
}

export function opensubtitlesLanguageList(read: string, fallbacks: string[]): string {
  const codes = [read, ...fallbacks]
    .map((code) => languageOption(code)?.opensubtitles)
    .filter((code): code is string => Boolean(code));
  return [...new Set(codes)].sort().join(",");
}

export function subdlLanguageList(read: string, fallbacks: string[]): string {
  const codes = [read, ...fallbacks]
    .map((code) => languageOption(code)?.subdl)
    .filter((code): code is string => Boolean(code));
  return [...new Set(codes)].join(",");
}

export function releaseGroup(name: string): string {
  const match = name.match(/\[([^\]]{2,40})\]/);
  if (match) return match[1].trim();
  const plain = name.match(/\b([A-Za-z][A-Za-z0-9]{1,20})\s*$/);
  return plain?.[1] ?? "";
}

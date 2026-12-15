const MINUS = /[\u2212\u2013\u2014]/g;

/**
 * Parse a typed offset. Negative means subtitles appear earlier.
 * Accepts -1.25, -1,25, −1.25 (Unicode minus), and +0.5.
 * Returns null when the text isn't a number. Does not snap to notches.
 */
export function parseOffset(input: string): number | null {
  let text = input.trim().toLowerCase();
  text = text.replace(MINUS, "-");
  text = text.replace(/\s+/g, "");
  text = text.replace(/,/g, ".");
  text = text.replace(/s$/, "");
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  return value;
}

/** Snap a slider value onto 0.5 s notches. Half steps round away from zero. */
export function snapToNotch(seconds: number, notch = 0.5): number {
  if (!Number.isFinite(seconds)) return 0;
  const steps = Math.round(Math.abs(seconds) / notch);
  const sign = seconds < 0 ? -1 : 1;
  const snapped = sign * steps * notch;
  const rounded = Number(snapped.toFixed(4));
  return rounded === 0 ? 0 : rounded;
}

export function formatOffset(seconds: number): string {
  const sign = seconds > 0 ? "+" : seconds < 0 ? "−" : "";
  return `${sign}${Math.abs(seconds).toFixed(2)} s`;
}

/** Keep a known player-frame list when a later report has none. */
export function mergeFrameOrigins(previous: string[] | undefined, reported: string[] | undefined): string[] {
  const next = [...new Set((reported ?? []).map((item) => String(item || "").trim()).filter(Boolean))];
  if (next.length) return next.slice(0, 4);
  return previous ?? [];
}

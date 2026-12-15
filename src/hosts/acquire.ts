import type { HostResult } from "../shared/types.ts";

export interface DownloadAttempt {
  ok: boolean;
  quotaExhausted?: boolean;
  reason?: string;
}

/**
 * Try ranked results in order. A quota failure or a broken download moves to
 * the next host result instead of stopping the watch session.
 */
export async function acquireFirstWorking(
  ranked: HostResult[],
  download: (result: HostResult) => Promise<DownloadAttempt>,
): Promise<{ result: HostResult; tried: string[] } | { error: string; tried: string[] }> {
  const tried: string[] = [];
  if (ranked.length === 0) {
    return { error: "No subtitle results.", tried };
  }
  let lastReason = "Every download failed.";
  for (const result of ranked) {
    tried.push(result.source);
    const attempt = await download(result);
    if (attempt.ok) return { result, tried };
    if (attempt.reason) lastReason = attempt.reason;
  }
  return { error: lastReason, tried };
}

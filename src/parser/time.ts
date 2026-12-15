/** Parse SRT, VTT, or ASS timestamps into seconds. */
export function parseTimestamp(raw: string): number | null {
  const text = raw.trim();
  const srt = text.match(/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (srt) {
    return hms(Number(srt[1]), Number(srt[2]), Number(srt[3]), Number(srt[4].padEnd(3, "0")));
  }
  const short = text.match(/^(\d{1,2}):(\d{2})[,.](\d{1,3})$/);
  if (short) {
    return hms(0, Number(short[1]), Number(short[2]), Number(short[3].padEnd(3, "0")));
  }
  const ass = text.match(/^(\d{1,2}):(\d{2}):(\d{2})\.(\d{2})$/);
  if (ass) {
    return hms(Number(ass[1]), Number(ass[2]), Number(ass[3]), Number(ass[4]) * 10);
  }
  return null;
}

function hms(h: number, m: number, s: number, ms: number): number | null {
  if (m > 59 || s > 59) return null;
  return h * 3600 + m * 60 + s + ms / 1000;
}

export function formatTimestampSrt(seconds: number): string {
  const safe = Math.max(0, seconds);
  const msTotal = Math.round(safe * 1000);
  const ms = msTotal % 1000;
  const total = Math.floor(msTotal / 1000);
  const s = total % 60;
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  return `${pad(h, 2)}:${pad(m, 2)}:${pad(s, 2)},${pad(ms, 3)}`;
}

function pad(n: number, width: number): string {
  return String(n).padStart(width, "0");
}

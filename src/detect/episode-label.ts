/** One line for a season and episode. A missing season is not left as a blank word. */
export function formatSeasonEpisode(season?: number | null, episode?: number | null): string {
  const s = finite(season);
  const e = finite(episode);
  if (s != null && e != null) return `Season ${s}, Episode ${e}`;
  if (e != null) return `Episode ${e}`;
  if (s != null) return `Season ${s}`;
  return "";
}

/** Toast and file label. Episode 1 with no season is "Title, Episode 1", never "Season  Episode 1". */
export function formatTitleWithNumbers(title: string, season?: number | null, episode?: number | null): string {
  const name = title.trim();
  const numbers = formatSeasonEpisode(season, episode);
  if (!name) return numbers;
  if (!numbers) return name;
  if (finite(season) != null && finite(episode) != null) return `${name} S${season}E${episode}`;
  return `${name}, ${numbers}`;
}

function finite(value: number | null | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

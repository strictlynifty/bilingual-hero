import type { Settings, StyleSettings } from "./types.ts";

export const DEFAULT_STYLE: StyleSettings = {
  fontFamily: 'system-ui, "Segoe UI", Roboto, sans-serif',
  fontSize: 5.4,
  color: "#fafafa",
  outlineWidth: 2.4,
  outlineColor: "#14161a",
  shadow: true,
  backgroundOn: false,
  backgroundColor: "#14161a",
  backgroundOpacity: 0.55,
  verticalPosition: 14,
};

export const STREAM_STYLE: StyleSettings = {
  fontFamily: 'system-ui, "Segoe UI", Roboto, sans-serif',
  fontSize: 7.2,
  color: "#fafafa",
  outlineWidth: 3.4,
  outlineColor: "#14161a",
  shadow: true,
  backgroundOn: true,
  backgroundColor: "#14161a",
  backgroundOpacity: 0.5,
  verticalPosition: 12,
};

export const DEFAULT_SETTINGS: Settings = {
  heard: "",
  read: "",
  fallbacks: [],
  hearingImpaired: "exclude",
  hideSigns: true,
  useStreamStyle: false,
  style: DEFAULT_STYLE,
  streamStyle: STREAM_STYLE,
  checklistSeen: false,
};

export function activeStyle(settings: Settings, override?: StyleSettings, useStream?: boolean): StyleSettings {
  if (override) return override;
  return (useStream ?? settings.useStreamStyle) ? settings.streamStyle : settings.style;
}

export const SUGGESTED_FONTS = ["Verdana", "Arial", "Tahoma", "Segoe UI", "Trebuchet MS"] as const;
export const FONT_SAMPLE = "¿Dónde está? · Hé, daar!";

/** A chosen family, then the faces the subtitles already fall back to. */
export function subtitleFontStack(family: string): string {
  const name = family.replace(/["']/g, "").replace(/[;{}]/g, "").trim();
  if (!name) return '"Segoe UI", system-ui, sans-serif';
  if (name.toLowerCase() === "segoe ui") return '"Segoe UI", system-ui, sans-serif';
  return `"${name}", "Segoe UI", system-ui, sans-serif`;
}

/** The family a saved stack actually names first. */
export function fontFamilyName(stack: string): string {
  const quoted = String(stack || "").match(/"([^"]+)"/);
  if (quoted) return quoted[1];
  const first = String(stack || "").split(",")[0]?.trim();
  return first || "Segoe UI";
}

/**
 * Firefox has no list of installed fonts. Compare a probe drawn in the named
 * family with the same probe drawn in generic faces.
 */
export function fontInstalled(family: string): boolean {
  const name = family.replace(/["']/g, "").trim();
  if (!name) return false;
  if (/^(serif|sans-serif|monospace|system-ui|cursive|fantasy)$/i.test(name)) return true;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return true;
  const sample = "¿Dónde está? · Hé, daar! mmlliww";
  const width = (stack: string) => {
    context.font = `72px ${stack}`;
    return context.measureText(sample).width;
  };
  const quoted = `"${name}"`;
  const checks: Array<[string, string]> = [
    [`${quoted}, monospace`, "monospace"],
    [`${quoted}, sans-serif`, "sans-serif"],
    [`${quoted}, serif`, "serif"],
  ];
  return checks.some(([withName, generic]) => width(withName) !== width(generic));
}

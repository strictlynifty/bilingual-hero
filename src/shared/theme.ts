import { browserApi } from "../platform/browser.ts";

export const THEME_KEY = "bhTheme";

export async function applySavedTheme(): Promise<"dark" | "light"> {
  let theme: "dark" | "light" = "dark";
  try {
    const stored = await browserApi().storage.local.get(THEME_KEY);
    if (stored[THEME_KEY] === "light") theme = "light";
  } catch { /* stay dark */ }
  document.documentElement.classList.toggle("light", theme === "light");
  return theme;
}

export async function setTheme(theme: "dark" | "light"): Promise<void> {
  document.documentElement.classList.toggle("light", theme === "light");
  await browserApi().storage.local.set({ [THEME_KEY]: theme });
}

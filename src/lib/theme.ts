export const THEME_KEY = "theme";
export const THEMES = ["system", "light", "dark"] as const;
export type ThemePreference = (typeof THEMES)[number];

export function parseTheme(value: string | null | undefined): ThemePreference {
  return THEMES.find((t) => t === value) ?? "system";
}

export function resolveTheme(pref: ThemePreference, systemDark: boolean): "light" | "dark" {
  return pref === "system" ? (systemDark ? "dark" : "light") : pref;
}

export function nextTheme(pref: ThemePreference): ThemePreference {
  return THEMES[(THEMES.indexOf(pref) + 1) % THEMES.length];
}

/**
 * Runs in <head> before first paint so the page never flashes the wrong theme.
 * Keep it self-contained: it is inlined as a string. It also follows OS changes
 * while the preference is "system".
 */
export const THEME_INIT_SCRIPT = `(function(){try{
var d=document.documentElement,m=window.matchMedia("(prefers-color-scheme: dark)");
function pref(){var v=null;try{v=localStorage.getItem("${THEME_KEY}")}catch(e){}return v==="light"||v==="dark"?v:"system"}
function apply(){var p=pref();d.dataset.theme=p==="system"?(m.matches?"dark":"light"):p}
apply();m.addEventListener("change",apply);
window.addEventListener("storage",apply);
window.addEventListener("themechange",apply);
}catch(e){}})();`;

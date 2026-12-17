"use client";

import { useSyncExternalStore } from "react";

import { nextTheme, parseTheme, THEME_KEY, type ThemePreference } from "@/lib/theme";

const LABEL: Record<ThemePreference, string> = { system: "System", light: "Light", dark: "Dark" };

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener("themechange", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("themechange", onChange);
  };
}

function read(): ThemePreference {
  try {
    return parseTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return "system";
  }
}

const ICON: Record<ThemePreference, React.ReactNode> = {
  system: <path d="M3 5h18v11H3zM8 20h8M12 16v4" />,
  light: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  dark: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
};

/** Cycles system, light, dark. The choice is kept in localStorage. */
export function ThemeToggle() {
  // The server can't know the preference, so render "system" until hydrated.
  const pref = useSyncExternalStore(subscribe, read, () => "system" as ThemePreference);
  const next = nextTheme(pref);
  return (
    <button
      type="button"
      className="btn btn-sm h-8 w-8 px-0"
      title={`Theme: ${LABEL[pref]}. Switch to ${LABEL[next].toLowerCase()}.`}
      aria-label={`Theme: ${LABEL[pref]}. Switch to ${LABEL[next].toLowerCase()}.`}
      onClick={() => {
        try {
          if (next === "system") localStorage.removeItem(THEME_KEY);
          else localStorage.setItem(THEME_KEY, next);
        } catch {
          // Storage can be blocked; the theme then applies for this page only.
        }
        window.dispatchEvent(new Event("themechange"));
      }}
    >
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {ICON[pref]}
      </svg>
    </button>
  );
}

"use client";

/**
 * Dark / light theme switch. The theme lives on <html data-theme>, set before
 * first paint by the inline script in app/layout.tsx (so there is no flash)
 * and saved in localStorage. Switching spreads the new theme from the toggle
 * as an ink blob (View Transitions API, CSS in app/globals.css); without the
 * API, or with reduced motion, it switches instantly.
 */
import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

export const THEME_KEY = "briefready:v1:theme";
export type Theme = "dark" | "light";
const EVENT = "briefready:theme";

const current = (): Theme => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Private mode or storage full: the theme still applies for this visit.
  }
  window.dispatchEvent(new Event(EVENT));
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, current, () => "dark" as Theme);
  const dark = theme === "dark";

  function toggle(e: React.MouseEvent<HTMLButtonElement>) {
    const next: Theme = dark ? "light" : "dark";
    const root = document.documentElement;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || typeof document.startViewTransition !== "function") {
      apply(next);
      return;
    }
    // The blob starts at the toggle and must grow until its core (radius ≈ 27% of
    // the mask) covers the farthest corner of the screen.
    const r = e.currentTarget.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.style.setProperty("--ink-x", `${x}px`);
    root.style.setProperty("--ink-y", `${y}px`);
    root.style.setProperty("--ink-s", `${Math.ceil(far * 3.8)}px`);
    root.classList.add("ink-switch");
    const t = document.startViewTransition(() => flushSync(() => apply(next)));
    t.finished.finally(() => root.classList.remove("ink-switch"));
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark theme"
      title={dark ? "Switch to the light theme" : "Switch to the dark theme"}
      onClick={toggle}
      className="theme-toggle"
    >
      <span className="theme-knob" aria-hidden="true">
        {dark ? (
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
            <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <circle cx="12" cy="12" r="4" fill="currentColor" />
            <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
          </svg>
        )}
      </span>
    </button>
  );
}

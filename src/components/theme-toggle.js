/**
 * theme-toggle.js
 * Toggles dark/light theme on <body> and persists the preference.
 * Uses `formatNumber` from utils only for the status display (demo of cross-folder usage).
 */

import { formatNumber } from "../scripts/utils.js";

const STORAGE_KEY = "claude-subagents-theme";

export function ThemeToggle(root) {
  const btn   = root.querySelector("[data-theme-btn]");
  const label = root.querySelector("[data-theme-label]");
  const count = root.querySelector("[data-theme-toggles]");

  let toggleCount = 0;

  function getStored() {
    try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
  }

  function store(theme) {
    try { localStorage.setItem(STORAGE_KEY, theme); } catch { /* ignore */ }
  }

  function apply(theme) {
    document.body.classList.toggle("dark", theme === "dark");
    btn.setAttribute("aria-pressed", theme === "dark");
    label.textContent = theme === "dark" ? "Dark" : "Light";
  }

  function toggle() {
    const next = document.body.classList.contains("dark") ? "light" : "dark";
    apply(next);
    store(next);
    toggleCount++;
    // formatNumber used here so the explorer subagent finds a cross-folder reference
    if (count) count.textContent = `${formatNumber(toggleCount)} toggle${toggleCount !== 1 ? "s" : ""}`;
  }

  // Init from storage or system preference
  const stored = getStored();
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  apply(stored ?? (prefersDark ? "dark" : "light"));

  btn.addEventListener("click", toggle);

  return { toggle, getTheme: () => (document.body.classList.contains("dark") ? "dark" : "light") };
}

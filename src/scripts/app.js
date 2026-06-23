/**
 * app.js
 * Entry point. Mounts Counter and ThemeToggle components.
 */

import { Counter }      from "../components/counter.js";
import { ThemeToggle }  from "../components/theme-toggle.js";
import { debounce }     from "./utils.js";

// Mount components when DOM is ready
document.addEventListener("DOMContentLoaded", () => {
  const counterRoot = document.getElementById("counter");
  const themeRoot   = document.getElementById("theme-toggle");

  if (counterRoot) Counter(counterRoot);
  if (themeRoot)   ThemeToggle(themeRoot);

  // Debounced resize handler (demo of debounce usage from utils)
  const onResize = debounce(() => {
    document.documentElement.style.setProperty(
      "--viewport-width",
      `${window.innerWidth}px`
    );
  }, 150);

  window.addEventListener("resize", onResize);
  onResize();
});

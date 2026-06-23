/**
 * utils.js
 * Shared helpers used across components.
 * The `explorer` subagent is great for tracing where these are imported.
 * The `refactor` subagent can rename them across all files at once.
 */

/**
 * Formats a number with thousands separators and fixed decimals.
 * @param {number} n - The number to format.
 * @param {number} decimals - Decimal places (default 0).
 * @returns {string}
 */
export function formatNumber(n, decimals = 0) {
  if (typeof n !== "number" || isNaN(n)) return "—";
  return n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Clamps a value between min and max.
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/**
 * Debounces a function by `delay` ms.
 * @param {Function} fn
 * @param {number} delay
 * @returns {Function}
 */
export function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

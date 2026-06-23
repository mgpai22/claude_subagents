/**
 * counter.js
 * A simple counter component.
 * Uses `formatNumber` from utils to display the value,
 * and `clamp` to enforce min/max bounds.
 */

import { formatNumber, clamp } from "../scripts/utils.js";

const MIN = -999;
const MAX = 99999;

export function Counter(root) {
  let value = 0;

  // --- DOM setup ---
  const display = root.querySelector("[data-counter-display]");
  const btnInc  = root.querySelector("[data-counter-inc]");
  const btnDec  = root.querySelector("[data-counter-dec]");
  const btnReset = root.querySelector("[data-counter-reset]");

  function render() {
    display.textContent = formatNumber(value);
    display.classList.toggle("negative", value < 0);
    btnDec.disabled = value <= MIN;
    btnInc.disabled = value >= MAX;
  }

  function increment(step = 1) {
    value = clamp(value + step, MIN, MAX);
    render();
  }

  function decrement(step = 1) {
    value = clamp(value - step, MIN, MAX);
    render();
  }

  function reset() {
    value = 0;
    render();
  }

  // --- Event listeners ---
  btnInc.addEventListener("click", () => increment());
  btnDec.addEventListener("click", () => decrement());
  btnReset.addEventListener("click", reset);

  // Keyboard: arrow keys when the counter root is focused
  root.addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp")   { e.preventDefault(); increment(); }
    if (e.key === "ArrowDown") { e.preventDefault(); decrement(); }
    if (e.key === "r")         { reset(); }
  });

  // Initial render
  render();

  return { increment, decrement, reset, getValue: () => value };
}

// Playback controller for the interactive explainer.
import { TOTAL_MS, chapterStarts, clamp } from "./timeline.js";

export function createPlayer(initialMode = "capability") {
  let mode = initialMode === "blocked" ? "blocked" : "capability";
  let elapsed = 0;
  let playing = true;

  return {
    get mode() { return mode; },
    get elapsed() { return elapsed; },
    get total() { return TOTAL_MS; },
    get playing() { return playing; },
    get finished() { return !playing && elapsed >= TOTAL_MS; },

    setMode(next) {
      mode = next === "blocked" ? "blocked" : "capability";
    },
    play() {
      if (elapsed >= TOTAL_MS) elapsed = 0;
      playing = true;
    },
    pause() {
      playing = false;
    },
    toggle() {
      if (playing) playing = false;
      else this.play();
    },
    restart() {
      elapsed = 0;
      playing = true;
    },
    seek(ms) {
      elapsed = clamp(ms, 0, TOTAL_MS);
      if (elapsed >= TOTAL_MS) playing = false;
    },
    nudge(deltaMs) {
      this.seek(elapsed + deltaMs);
    },
    jump(chapterIdx) {
      const starts = chapterStarts(mode);
      const idx = clamp(chapterIdx, 0, starts.length - 1);
      elapsed = starts[idx];
      playing = true;
    },
    step(dtMs) {
      if (!playing) return;
      elapsed = clamp(elapsed + dtMs, 0, TOTAL_MS);
      if (elapsed >= TOTAL_MS) playing = false;
    },
  };
}

export function keyAction(event) {
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  const target = event.target;
  if (!target) return null;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON" || tag === "A") return null;
  if (target.closest && target.closest("button, a, [role='button'], input[type='radio'], input[type='checkbox']")) return null;
  switch (event.key) {
    case " ":
    case "k":
    case "K":
      return { type: "toggle" };
    case "ArrowLeft":
      return { type: "nudge", delta: -4000 };
    case "ArrowRight":
      return { type: "nudge", delta: 4000 };
    case "[":
      return { type: "chapter", delta: -1 };
    case "]":
      return { type: "chapter", delta: 1 };
    case "Home":
      return { type: "seek", ms: 0 };
    case "End":
      return { type: "seek", ms: TOTAL_MS };
    default:
      return null;
  }
}

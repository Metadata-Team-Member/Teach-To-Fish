// Page wiring: playback, controls, chapters, HUD badges, and WebGL renderer.
import { sceneAt, chaptersFor, describe } from "./timeline.js";
import { createPlayer, keyAction } from "./player.js";
import { createThreeScene, webglAvailable } from "./scene3d.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(window.location.search);
const reduced = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : false;
const initialMode = params.get("mode") === "blocked" ? "blocked" : "capability";
const player = createPlayer(initialMode);

if (params.has("t")) {
  player.seek((Number(params.get("t")) || 0) * 1000);
  if (params.get("pause") === "1") player.pause();
}
if (reduced && !params.has("t")) player.pause();

const viewport = $("viewport");
const canvas = $("gl");
const overlay = $("overlay");
const fallback = $("fallback");
const hudDay = $("hud-day");
const hudMeals = $("hud-meals");
const hudStatus = $("hud-status");
const pillarsBar = $("pillars");
const cap = $("cap");
const capKey = $("cap-key");
const capText = $("cap-text");
const otherBtn = $("other");
const desc = $("scene-desc");
const seek = $("seek");
const timeEl = $("time");
const playLabel = $("play-label");
const playIcon = $("play-icon");
const chips = $("chips");

let view = null;
let raf = 0;
let lastNow = 0;
let lastCapId = "";
let lastDesc = "";

const mmss = (ms) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function buildChips() {
  chips.innerHTML = "";
  chaptersFor(player.mode).forEach((ch, idx) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip";
    btn.dataset.index = String(idx);
    const num = document.createElement("span");
    num.className = "num";
    num.setAttribute("aria-hidden", "true");
    num.textContent = String(idx + 1);
    const title = document.createElement("span");
    title.className = "title";
    title.textContent = ch.title;
    btn.append(num, title);
    btn.setAttribute("aria-label", `Chapter ${idx + 1}: ${ch.title}`);
    btn.addEventListener("click", () => {
      player.jump(idx);
      kick();
    });
    li.appendChild(btn);
    chips.appendChild(li);
  });
  seek.max = String(player.total);
}

function updateUi(state) {
  const chapters = chaptersFor(player.mode);
  if (lastCapId !== player.mode + ":" + state.chapter.id) {
    lastCapId = player.mode + ":" + state.chapter.id;
    capKey.textContent = state.chapter.key || "";
    capKey.hidden = !state.chapter.key;
    capText.textContent = state.chapter.caption;
    if (!reduced) {
      cap.classList.remove("in");
      void cap.offsetWidth;
      cap.classList.add("in");
    }
    chips.querySelectorAll(".chip").forEach((b, i) => {
      if (i === state.chapterIndex) b.setAttribute("aria-current", "step");
      else b.removeAttribute("aria-current");
    });
  }

  // On-stage colour-blind-friendly HUD pills (Day + Numeric Meals + Status)
  if (hudDay.textContent !== state.dayLabel) hudDay.textContent = state.dayLabel;
  const mealStr = state.mealsCount === 1 ? "1 meal" : `${state.mealsCount} meals`;
  if (hudMeals.textContent !== mealStr) hudMeals.textContent = mealStr;
  if (hudStatus.textContent !== state.statusText) hudStatus.textContent = state.statusText;
  hudStatus.dataset.kind = state.statusKind;
  pillarsBar.hidden = !state.showPillars;

  // Offer comparison switch on the final chapter
  const isLast = state.chapterIndex === chapters.length - 1;
  const wantOther = isLast
    ? player.mode === "capability"
      ? "Compare: what if access to the pier is blocked?"
      : "Compare: skills + tools + fair access"
    : "";
  if (otherBtn.textContent !== wantOther) otherBtn.textContent = wantOther;
  otherBtn.hidden = !wantOther;

  const dText = describe(state);
  if (dText !== lastDesc) {
    lastDesc = dText;
    desc.textContent = dText;
  }

  seek.value = String(Math.round(state.ms));
  seek.setAttribute(
    "aria-valuetext",
    `Chapter ${state.chapterIndex + 1} of ${chapters.length}, ${state.chapter.title}: ${mmss(state.ms)} of ${mmss(state.total)}`
  );
  seek.style.setProperty("--pct", `${state.percent.toFixed(2)}%`);
  timeEl.textContent = `${mmss(state.ms)} / ${mmss(state.total)}`;

  const label = player.finished ? "Play again" : player.playing ? "Pause" : "Play";
  if (playLabel.textContent !== label) {
    playLabel.textContent = label;
    playIcon.className = "glyph " + (player.playing ? "pause" : player.finished ? "replay" : "play");
  }
}

function draw() {
  const state = sceneAt(player.elapsed, player.mode);
  if (view) view.render(state);
  updateUi(state);
  window.__story = {
    ms: Math.round(player.elapsed),
    chapter: state.chapter.id,
    mode: player.mode,
    renderer: view ? view.kind : "fallback",
    playing: player.playing,
    meals: state.mealsCount,
  };
}

function loop(now) {
  raf = 0;
  if (document.hidden) return;
  const dt = Math.min(50, Math.max(0, now - lastNow));
  lastNow = now;
  player.step(dt);
  draw();
  if (player.playing) raf = requestAnimationFrame(loop);
}

function kick() {
  if (document.hidden) {
    draw();
    return;
  }
  if (player.playing && !raf) {
    lastNow = performance.now();
    raf = requestAnimationFrame(loop);
  }
  draw();
}

function switchMode(nextMode) {
  player.setMode(nextMode);
  document.querySelectorAll('input[name="mode"]').forEach((inp) => {
    inp.checked = inp.value === player.mode;
  });
  buildChips();
  lastCapId = "";
  player.jump(3); // Jump directly to Chapter 4 where the two paths diverge
  kick();
}

$("play").addEventListener("click", () => {
  player.toggle();
  kick();
});

$("restart").addEventListener("click", () => {
  player.restart();
  kick();
});

seek.addEventListener("input", () => {
  player.seek(Number(seek.value));
  kick();
});

otherBtn.addEventListener("click", () => {
  switchMode(player.mode === "capability" ? "blocked" : "capability");
});

document.querySelectorAll('input[name="mode"]').forEach((inp) => {
  inp.checked = inp.value === player.mode;
  inp.addEventListener("change", () => {
    if (inp.checked) switchMode(inp.value);
  });
});

window.addEventListener("keydown", (e) => {
  const act = keyAction(e);
  if (!act) return;
  e.preventDefault();
  if (act.type === "toggle") player.toggle();
  else if (act.type === "nudge") player.nudge(act.delta);
  else if (act.type === "seek") player.seek(act.ms);
  else if (act.type === "chapter") {
    const cur = sceneAt(player.elapsed, player.mode).chapterIndex;
    player.jump(cur + act.delta);
  }
  kick();
});

// Boot renderer
if (webglAvailable()) {
  try {
    view = createThreeScene(canvas, overlay);
    viewport.classList.remove("loading");
  } catch {
    fallback.hidden = false;
    viewport.classList.remove("loading");
  }
} else {
  fallback.hidden = false;
  viewport.classList.remove("loading");
}

buildChips();
kick();

// Redraw once more after layout/fonts settle (helps paused/reduced-motion start)
requestAnimationFrame(() => {
  if (view) view.resize && view.resize();
  draw();
});

// ResizeObserver so paused state still redraws after layout changes
if (typeof ResizeObserver !== "undefined" && view) {
  const ro = new ResizeObserver(() => {
    if (view.resize) view.resize();
    draw();
  });
  ro.observe(viewport);
}

// Pause render loop when tab hidden; redraw when visible again
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  } else {
    kick();
  }
});

// Reset view button (shown after user drags the stage)
const resetBtn = document.createElement("button");
resetBtn.type = "button";
resetBtn.className = "btn ghost reset-view";
resetBtn.textContent = "Reset view";
resetBtn.hidden = true;
resetBtn.setAttribute("aria-label", "Reset camera view");
document.querySelector(".keys")?.before(resetBtn);
resetBtn.addEventListener("click", () => {
  if (view && view.resetView) view.resetView();
  resetBtn.hidden = true;
  draw();
});
if (view && canvas) {
  canvas.addEventListener("pointerup", () => {
    if (view.hasOrbitOffset && view.hasOrbitOffset()) resetBtn.hidden = false;
  });
}

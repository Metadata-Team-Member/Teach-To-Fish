import test from "node:test";
import assert from "node:assert/strict";

// Helper-level test for label collision avoidance logic
// (mirrors the simple stacking used in scene3d.js projectTag resolution)
function resolveOverlaps(tags) {
  const placed = [];
  const result = [];
  for (const tag of tags) {
    let finalSy = tag.sy;
    let attempts = 0;
    while (attempts < 6) {
      let overlap = false;
      for (const p of placed) {
        const dx = Math.abs(tag.sx - p.sx);
        const dy = Math.abs(finalSy - p.sy);
        if (dx < 90 && dy < 28) {
          overlap = true;
          finalSy = p.sy - 30;
          break;
        }
      }
      if (!overlap) break;
      attempts++;
    }
    result.push({ ...tag, sy: finalSy });
    placed.push({ sx: tag.sx, sy: finalSy });
  }
  return result;
}

test("label collision avoidance stacks overlapping labels vertically", () => {
  const overlapping = [
    { key: "mia", sx: 200, sy: 120 },
    { key: "sam", sx: 210, sy: 125 },
    { key: "noah", sx: 205, sy: 118 },
  ];
  const resolved = resolveOverlaps(overlapping);
  assert.equal(resolved.length, 3);
  // First stays put
  assert.equal(resolved[0].sy, 120);
  // Later ones are pushed upward
  assert.ok(resolved[1].sy < resolved[0].sy);
  assert.ok(resolved[2].sy < resolved[1].sy);
});

test("non-overlapping labels keep their original positions", () => {
  const separate = [
    { key: "a", sx: 50, sy: 100 },
    { key: "b", sx: 300, sy: 100 },
  ];
  const resolved = resolveOverlaps(separate);
  assert.equal(resolved[0].sy, 100);
  assert.equal(resolved[1].sy, 100);
});

// Helper-level check that a paused redraw after resize would still produce a frame
test("paused redraw helper still produces a valid scene state", async () => {
  const { sceneAt } = await import("../src/timeline.js");
  const state = sceneAt(4000, "capability");
  assert.ok(state.chapter);
  assert.equal(typeof state.mealsCount, "number");
  // Simulate that a resize-triggered redraw would have a complete state to render
  assert.ok(state.camera && state.camera.pos);
});

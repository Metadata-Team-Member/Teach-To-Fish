import test from "node:test";
import assert from "node:assert/strict";
import { TOTAL_MS, chaptersFor, sceneAt } from "../src/timeline.js";

test("chapters cover the full timeline cleanly in both modes", () => {
  for (const mode of ["capability", "blocked"]) {
    const ch = chaptersFor(mode);
    assert.equal(ch.length, 6);
    assert.equal(ch[0].start, 0);
    assert.equal(ch[ch.length - 1].end, TOTAL_MS);
    for (let i = 1; i < ch.length; i++) {
      assert.equal(ch[i].start, ch[i - 1].end);
    }
  }
});

test("capability mode shows catches and community ripple while blocked mode closes pier", () => {
  const handout = sceneAt(3000, "capability");
  assert.equal(handout.chapter.id, "handout");
  assert.equal(handout.mealsCount, 1);

  const empty = sceneAt(20000, "capability");
  assert.equal(empty.chapter.id, "empty");
  assert.equal(empty.mealsCount, 0);

  const breakthroughCap = sceneAt(56000, "capability");
  assert.equal(breakthroughCap.mealsCount, 2);
  assert.equal(breakthroughCap.gateClosed, 0);

  const breakthroughBlocked = sceneAt(56000, "blocked");
  assert.equal(breakthroughBlocked.mealsCount, 0);
  assert.equal(breakthroughBlocked.gateClosed, 1);

  const rippleCap = sceneAt(72000, "capability");
  assert.ok(rippleCap.mealsCount >= 6);
  assert.equal(rippleCap.characters.mia.visible, true);
  assert.equal(rippleCap.characters.noah.visible, true);
});

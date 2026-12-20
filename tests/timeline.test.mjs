import test from "node:test";
import assert from "node:assert/strict";
import { TOTAL_MS, chaptersFor, sceneAt, describe } from "../src/timeline.js";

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
  assert.equal(breakthroughCap.dayLabel, "Day 6");

  const breakthroughBlocked = sceneAt(56000, "blocked");
  assert.equal(breakthroughBlocked.mealsCount, 0);
  assert.equal(breakthroughBlocked.gateClosed, 1);

  const rippleCap = sceneAt(72000, "capability");
  assert.ok(rippleCap.mealsCount >= 6);
  assert.equal(rippleCap.characters.mia.visible, true);
  assert.equal(rippleCap.characters.noah.visible, true);
});

test("day labels progress without skipping from Day 5 to Day 7", () => {
  const day4 = sceneAt(30000, "capability");
  assert.equal(day4.dayLabel, "Day 4");
  const day5 = sceneAt(40000, "capability");
  assert.equal(day5.dayLabel, "Day 5");
  const day6 = sceneAt(50000, "capability");
  assert.equal(day6.dayLabel, "Day 6");
  const week2 = sceneAt(65000, "capability");
  assert.equal(week2.dayLabel, "Week 2");
});

test("describe includes meals count and path status for screen readers", () => {
  const state = sceneAt(3000, "capability");
  const text = describe(state);
  assert.ok(text.includes("1 meal") || text.includes("meals"));
  assert.ok(text.includes("path:"));
  assert.ok(text.includes(state.dayLabel));
  assert.ok(text.includes(state.chapter.caption.slice(0, 20)));

  const blocked = sceneAt(56000, "blocked");
  const bText = describe(blocked);
  assert.ok(bText.includes("skills without access"));
  assert.ok(bText.includes("0 meals") || bText.includes("meals"));
});

test("softened empty-chapter caption avoids harsh dependency wording", () => {
  const empty = chaptersFor("capability").find((c) => c.id === "empty");
  assert.ok(empty.caption.includes("a person can be left back at square one"));
  assert.ok(!empty.caption.toLowerCase().includes("dependency leaves"));
});

test("no character uses the sinking seated pose anywhere in the timeline", () => {
  for (const mode of ["capability", "blocked"]) {
    for (let ms = 0; ms <= 88000; ms += 100) {
      const state = sceneAt(ms, mode);
      for (const key of ["sam", "alex", "mia", "noah"]) {
        assert.notEqual(state.characters[key].pose, "sit", `${key} at ${ms}ms (${mode})`);
      }
    }
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("index.html has cache-busters, no inline scripts, and no GitHub links", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(html.includes("css/styles.css?v=3"));
  assert.ok(html.includes("js/app.js?v=3"));
  assert.ok(!html.includes("<script>") || !html.includes("</script>\n  <script"));
  assert.ok(!/<script(?![^>]*src=)/i.test(html));
  assert.ok(!html.toLowerCase().includes("github.com"));
  assert.ok(!html.includes("inline"));
});

test("styles.css contains reset-view styles", () => {
  const css = readFileSync(new URL("../css/styles.css", import.meta.url), "utf8");
  assert.ok(css.includes(".reset-view"));
});

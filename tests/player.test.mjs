import test from "node:test";
import assert from "node:assert/strict";
import { keyAction } from "../src/player.js";

test("keyAction does not hijack Space or Enter when a button, link, or radio has focus", () => {
  const buttonEvent = {
    key: " ",
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    target: { tagName: "BUTTON", closest: () => null },
  };
  assert.equal(keyAction(buttonEvent), null);

  const linkEvent = {
    key: "Enter",
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    target: { tagName: "A", closest: () => null },
  };
  assert.equal(keyAction(linkEvent), null);

  const radioEvent = {
    key: " ",
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    target: {
      tagName: "INPUT",
      closest: (sel) => (sel.includes("radio") ? {} : null),
    },
  };
  assert.equal(keyAction(radioEvent), null);
});

test("keyAction still returns toggle for Space when focus is on the body", () => {
  const bodyEvent = {
    key: " ",
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    target: { tagName: "BODY", closest: () => null },
  };
  const act = keyAction(bodyEvent);
  assert.equal(act?.type, "toggle");
});

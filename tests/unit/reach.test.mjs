// lib/reach.js: what a board says when the machine its state comes from can't be reached, or a read failed.
// Run with `node --test 'tests/unit/*.test.mjs'`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("./stub-hooks.mjs", import.meta.url);
const { offline, unreachable, staleness } = await import("../../lib/reach.js");

const list = [{ name: null, layout: "ready" }, { name: "box", layout: "unavailable" }, { name: "vps", layout: "loading" }];

test("only a listed machine whose layout is unavailable is offline; this computer never", () => {
  assert.equal(offline(null, list), false);
  assert.equal(offline("box", list), true);
  assert.equal(offline("vps", list), false, "still connecting");
  assert.equal(offline("gone", list), false, "not listed");
  assert.deepEqual([...unreachable(list)], ["box"]);
});

test("current state says nothing", () => {
  assert.equal(staleness("vps", { readOk: Date.now(), list }), null);
  assert.equal(staleness(null, { readOk: Date.now(), list }), null);
});

test("offline wins over a failed read, and says how old the state is", () => {
  const now = Date.parse("2026-12-04T12:00:00Z");
  const s = staleness("box", { readOk: now - 12 * 60000, failed: true, error: "boom", now, list });
  assert.equal(s.tag, "offline");
  assert.equal(s.text, "offline · as of 12m ago");
  assert.match(s.tip, /box can't be reached/);
});

test("a failed read on a reachable machine is 'read failed', with the error in the tip", () => {
  const now = Date.now();
  const s = staleness(null, { readOk: now - 3 * 3600000, failed: true, error: "exit 1", now, list });
  assert.equal(s.text, "read failed · as of 3h ago");
  assert.match(s.tip, /this computer failed: exit 1/);
  assert.equal(staleness("box", { list }).text, "offline · never read");
});

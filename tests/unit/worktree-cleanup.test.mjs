// "Clean up N finished worktrees": only ones that lose nothing go; the rest are named with why.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
register("./stub-hooks.mjs", import.meta.url);
const { keepReason, autoCleanable } = await import("../../mods/worktree-support/main.js");

test("what a bulk clean-up keeps, and why", () => {
  assert.equal(keepReason({ dirty: 0, unpushed: 0, why: "remote gone" }), null);
  assert.equal(keepReason({ dirty: 0, unpushed: 4, why: "merged" }), null, "a merged PR's squash leaves its commits on no remote");
  assert.equal(keepReason({ dirty: 0, unpushed: 1, why: "remote gone" }), "1 unpushed commit");
  assert.equal(keepReason({ dirty: 0, unpushed: 3, why: "PR closed" }), "3 unpushed commits");
  assert.equal(keepReason({ dirty: 2, unpushed: 0, why: "merged" }), "2 uncommitted changes");
  assert.equal(keepReason({ dirty: null, unpushed: 0, why: "merged" }), "couldn't look");
});

test("what the automatic clean-up takes on its own (herdr-cxg)", () => {
  const ok = { why: "merged", intact: true, intoMain: true, path: "/r/.worktrees/login-form", main: "/r" };
  assert.equal(autoCleanable(ok), true);
  assert.equal(autoCleanable({ ...ok, path: "/elsewhere/login-form" }), true, "a worktree outside the repo");
  assert.equal(autoCleanable({ ...ok, intoMain: false }), false, "merged into an integration branch or a stacked base");
  assert.equal(autoCleanable({ ...ok, intact: false }), false);
  assert.equal(autoCleanable({ ...ok, why: "PR closed" }), false);
  assert.equal(autoCleanable({ ...ok, path: "/r/.fleet/worktrees/mm-data-platform-cdidn.2" }), false, "agent-fleet's");
  assert.equal(autoCleanable({ ...ok, path: "/r/.claude/worktrees/x" }), false, "agent-fleet before 0.30.0, Claude Code's");
});

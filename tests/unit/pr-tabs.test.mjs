// Which PR tabs pr-board closes by itself once their PR is over (herdr-3aa): finishedTabCandidates in lib/prflow.js.
// Run with `node --test 'tests/unit/*.test.mjs'`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("./stub-hooks.mjs", import.meta.url);
const { finishedTabCandidates, tabName, tabNames } = await import("../../lib/prflow.js");

const tab = (id, name, over = {}) => ({ id, name, panes: 1, status: "idle", ...over });
globalThis.__herdrStubs = {
  spaces: () => [
    { id: "s1", name: "PR Reviews", tabs: [
      tab("t1", "mm-core#12"),                                // left the queue, idle: a candidate
      tab("t2", "mm-core#13"),                                // still in the queue
      tab("t3", "mm-core#14", { status: "working" }),         // its agent works
      tab("t4", "mm-core#15", { status: "blocked" }),         // its agent waits for you
      tab("t5", "mm-core#16", { panes: 2 }),                  // holds something else too
      tab("t6", "mm-core#17", { status: "done" }),            // done: a candidate
      tab("t7", "notes"),                                     // not a PR's tab
    ] },
    { id: "s2", name: "Other", tabs: [tab("t8", "mm-core#12")] },
  ],
};
const keys = { "mm-core#12": "acme/mm-core#12", "mm-core#13": "acme/mm-core#13", "mm-core#14": "acme/mm-core#14",
  "mm-core#15": "acme/mm-core#15", "mm-core#16": "acme/mm-core#16", "mm-core#17": "acme/mm-core#17" };

test("only quiet one-pane PR tabs in the PR space whose PR left the queue", () => {
  const got = finishedTabCandidates("s1", keys, new Set(["acme/mm-core#13"]));
  assert.deepEqual(got.map((c) => c.tab), ["t1", "t6"]);
  assert.deepEqual(got[0], { tab: "t1", key: "acme/mm-core#12", short: "mm-core#12" });
});

test("no PR space, nothing", () => {
  assert.deepEqual(finishedTabCandidates("nope", keys, new Set()), []);
});

test("a PR tab is 'PR #275'; with the repository only while another PR in the queue has that number", async () => {
  const queue = (keys) => ({ data: { sections: [{ items: keys.map((key) => ({ key })) }] } });
  globalThis.__herdrStubs.shared = () => queue(["acme/acme-plugins#275", "acme/mm-core#12"]);
  assert.equal(tabName("acme/acme-plugins#275"), "PR #275");
  assert.deepEqual(tabNames("acme/acme-plugins#275"), ["PR #275", "PR #275 acme-plugins", "#275 acme-plugins", "acme-plugins#275"]);
  globalThis.__herdrStubs.shared = () => queue(["acme/acme-plugins#275", "acme/mm-core#275"]);
  await new Promise((r) => setTimeout(r, 2100)); // the numbers are counted at most every 2 s
  assert.equal(tabName("acme/acme-plugins#275"), "PR #275 acme-plugins");
  assert.ok(!tabNames("acme/acme-plugins#275").includes("PR #275"), "a bare number that two PRs share names neither");
});

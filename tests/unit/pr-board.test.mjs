// pr-board's model: grouping by your next move, the next-step sentence, who's involved.
import { test } from "node:test";
import assert from "node:assert/strict";
import { arrange, nextStep, people, waitingOn, splitTitle, moveOf, ago, actionsFor, agentAtWork, placeText } from "../../mods/pr-board/model.js";

const row = (stage, over = {}, rec = {}) => ({ key: `o/r#${over.n ?? 1}`, stage, role: "reviewer", title: "t", detail: "", ...over, rec });

test("the pane groups by your next move: actions in order, then waiting, later, dormant", () => {
  const rows = [row("WAITING", { n: 1 }), row("READY", { n: 2 }), row("LOOP_ALARM", { n: 3 }), row("MY_MERGE", { n: 4 }), row("SNOOZED", { n: 5 }), row("DORMANT", { n: 6 }), row("READY", { n: 7 })];
  const blocks = arrange(rows);
  assert.deepEqual(blocks.map((b) => [b.group, b.label, b.rows.length]), [
    ["you", "Decide", 1], ["you", "Review", 2], ["you", "Merge", 1], ["waiting", "Waiting on others", 1], ["later", "Later", 1], ["dormant", "Dormant", 1]]);
  assert.equal(moveOf(row("READY"))[2], "review", "space reviews");
});

test("the next step says what to do; red only for real problems", () => {
  assert.equal(nextStep(row("READY", {}, { reviewedSha: "5a3fd56d950e", open: { high: 1 } })).text, "Re-review what changed since 5a3fd56 · 1 high open");
  assert.equal(nextStep(row("READY", {}, { files: 33 })).text, "First review");
  assert.equal(nextStep(row("READY", {}, {})).problem, false);
  assert.equal(nextStep(row("READY", {}, { conflicts: true, ci: "FAILURE" })).problem, false, "a colleague's CI and conflicts are the author's to fix");
  assert.equal(nextStep(row("READY", {}, { ci: "FAILURE" })).text, "First review", "said, not red");
  assert.equal(nextStep(row("MY_DRAFT", { role: "author" }, { conflicts: true })).problem, true, "on your own PR they're yours");
  const alarm = nextStep(row("LOOP_ALARM", { detail: "3 review rounds already" }));
  assert.equal(alarm.text, "3 review rounds already: talk to the author");
  assert.equal(alarm.problem, true);
  assert.equal(nextStep(row("MY_BLOCKED", {}, { ci: "FAILURE", conflicts: true })).text, "Fix failing CI and the conflicts");
  assert.equal(nextStep(row("MY_MERGE", {}, { ci: "SUCCESS", reviewers: [{ who: "a", state: "APPROVED" }, { who: "b", state: "COMMENTED" }] })).text, "Merge · 1 approved · CI ✓");
});

test("who's involved: the author, then reviewers with what they said; you as 'you'", () => {
  const p = people(row("READY", {}, { author: "vic", reviewers: [{ who: "ann", state: "APPROVED" }, { who: "me", state: "COMMENTED" }], requested: ["bob", "ann"] }), "me");
  assert.equal(p.author, "vic");
  assert.deepEqual(p.others, [{ who: "ann", mark: "✓", pending: false }, { who: "you", mark: "", pending: false }, { who: "bob", mark: "", pending: true }]);
  assert.deepEqual(people(row("READY", {}, { author: "vic" }), "me").others, [{ who: "you", mark: "", pending: true }], "a PR you review names you");
  assert.equal(people(row("MY_PENDING", { role: "author" }, { author: "me" }), "me").author, "you");
});

test("a PR waiting on others says on whom and since when", () => {
  const now = Date.parse("2026-11-16T12:00:00Z");
  assert.deepEqual(waitingOn(row("WAITING", {}, { author: "vic", updated: "2026-11-14T12:00:00Z" }), "me", now), { who: "vic", since: "2d" });
  assert.deepEqual(waitingOn(row("MY_PENDING", { role: "author" }, { author: "me", requested: ["ann"], reviewers: [{ who: "bob", state: "APPROVED" }], updated: "2026-11-16T09:00:00Z" }), "me", now), { who: "ann", since: "3h" });
  assert.equal(waitingOn(row("MY_PENDING", { role: "author" }, { author: "me" }), "me", now).who, "no reviewer yet");
});

test("titles lose their [tag] to a chip; times read 5m, 3h, 2d", () => {
  assert.deepEqual(splitTitle("[Feature] Login form"), { tag: "Feature", title: "Login form" });
  assert.deepEqual(splitTitle("feat(cml): x"), { tag: null, title: "feat(cml): x" });
  assert.equal(ago(5 * 60000), "5m");
  assert.equal(ago(3 * 3600000), "3h");
  assert.equal(ago(50 * 3600000), "2d");
});

test("a PR offers only what's possible now: no post, copy or approve before your review", () => {
  assert.deepEqual(actionsFor(row("READY", {}, { files: 8 })), { main: "review", also: [], keep: ["later", "ignore"] });
  assert.deepEqual(actionsFor(row("NEEDS_YOU")).main, "post");
  assert.deepEqual(actionsFor(row("WAITING", { detail: "clean · approve?" })), { main: "approve", also: ["ping", "review"], keep: ["later", "ignore"] });
  assert.equal(actionsFor(row("WAITING", { detail: "2 findings not posted" })).main, "post");
  assert.equal(actionsFor(row("MY_MERGE", { role: "author" })).main, "merge");
  assert.equal(actionsFor(row("MY_BUSY", { role: "author" })).main, null, "an agent is at it");
});

test("an agent you started keeps the PR in Your move, where it was; one that stopped to ask is your move too", () => {
  assert.deepEqual(moveOf(row("MY_BUSY", { role: "author", tab: "working" })).slice(0, 2), ["you", "Agents at work"], "working: still yours");
  assert.deepEqual(moveOf(row("REVIEWING")).slice(0, 2), ["you", "Review"], "a background review of a colleague's PR: under Review");
  assert.deepEqual(moveOf(row("REVIEWING", { held: ["you", "Decide", "nudge", 0] })), ["you", "Decide", null, 0], "where the pane last drew it");
  assert.deepEqual(moveOf(row("MY_BUSY", { role: "author", job: "job-20260301-101500-review-42-a1b2", held: ["you", "Get ready", "ready", 8] })).slice(0, 2), ["you", "Get ready"]);
  assert.equal(agentAtWork(row("REVIEWING")), true);
  assert.equal(agentAtWork(row("REVIEWING", { tab: "done" })), false, "stopped to ask: waits on you instead");
  for (const tab of ["done", "idle", "blocked"]) {
    const r = row("MY_BUSY", { role: "author", tab, detail: "pre-merge check" });
    assert.deepEqual(moveOf(r).slice(0, 2), ["you", "Answer its agent"], tab);
    assert.equal(actionsFor(r).main, null, "the answer goes in its tab");
  }
  assert.equal(nextStep(row("REVIEWING", { tab: "done" })).text, "Its agent stopped and waits for you: answer in its tab");
  assert.equal(moveOf(row("WAITING", { tab: "idle" }))[0], "waiting", "an idle tab beside a PR waiting on its author");
  assert.equal(moveOf(row("WAITING", { tab: "blocked" }))[1], "Answer its agent", "a blocked tab waits on you whatever the stage");
  const blocks = arrange([row("READY", { n: 1 }), row("LOOP_ALARM", { n: 2 }), row("REVIEWING", { n: 3, tab: "done" })]);
  assert.equal(blocks[0].label, "Answer its agent", "first in Your move");
});

// herdr-prboard.facts: the queue from pr-flow's listing facts (0.30.0) or, before, from its records.
import { register } from "node:module";
register("./stub-hooks.mjs", import.meta.url);
const { queueArgs, fromListing, recordOf } = await import("../../lib/prflow.js");

const FACTS = {
  head_ref: "login-form", base_ref: "main", head_sha: "abc123", ci: "FAILURE", review_decision: "CHANGES_REQUESTED",
  draft: false, conflicts: true, threads: { unresolved: 2, awaiting_reviewer: 1, awaiting_author: 1 }, reviewed_sha: "def456",
  open_findings: { high: 1, low: 2 }, pr_author: "vic", requested: ["ann", "team:qa"], reviews: [{ who: "bob", state: "APPROVED" }],
  last_push_at: "2026-11-16T09:00:00Z", updated_at: "2026-11-16T10:00:00Z", rounds: 2, summary: "Adds a login form.", reasons: ["new commits"], files: 7,
};

test("with facts and --no-save, the board reads the queue quietly and takes each PR's facts from it", () => {
  assert.deepEqual(queueArgs(new Set(["nosave", "facts"])).args, ["queue", "--format", "json", "--no-save"]);
  assert.deepEqual(queueArgs(new Set(["nosave", "facts"]), { sync: true, maxAge: "5m" }).args, ["sync", "--max-age", "5m", "--format", "json", "--no-save"]);
  assert.deepEqual(queueArgs(new Set(["nosave", "facts"]), { sync: true, maxAge: null }).args, ["sync", "--format", "json", "--no-save"]);
  const got = fromListing({ login: "me", warnings: ["a", "b", "c", "d"], sections: [{ items: [{ key: "o/r#1", facts: FACTS }, { key: "o/r#2", facts: null }] }] });
  assert.equal(got.me, "me");
  assert.deepEqual(got.warnings, ["b", "c", "d"]);
  assert.deepEqual(Object.keys(got.records), ["o/r#1"], "unknown facts: no record");
  assert.deepEqual(got.records["o/r#1"], {
    headRef: "login-form", baseRef: "main", headSha: "abc123", ci: "FAILURE", decision: "CHANGES_REQUESTED", draft: false, conflicts: true,
    threads: { unresolved: 2, awaitingReviewer: 1, awaitingAuthor: 1 }, reviewedSha: "def456", open: { high: 1, low: 2 }, old: {}, findingsSha: null, reasons: ["new commits"],
    author: "vic", requested: ["ann", "qa"], reviewers: [{ who: "bob", state: "APPROVED" }], lastPush: "2026-11-16T09:00:00Z",
    updated: "2026-11-16T10:00:00Z", rounds: 2, about: "Adds a login form.", files: 7, fixPlan: null, autoHandback: null, atlantis: null, roundEnd: null,
  });
  assert.deepEqual(recordOf({ draft: null, threads: null }), {
    headRef: null, baseRef: null, headSha: null, ci: null, decision: null, draft: false, conflicts: false, threads: null, reviewedSha: null,
    open: {}, old: {}, findingsSha: null, reasons: [], author: null, requested: [], reviewers: [], lastPush: null, updated: null, rounds: 0, about: null, files: null, fixPlan: null, autoHandback: null, atlantis: null, roundEnd: null,
  }, "nulls where pr-flow doesn't know");
  assert.deepEqual(recordOf({ fix_plan: { state: "waiting", items: 5, fix: 2 } }).fixPlan, { state: "waiting", items: 5, fix: 2 }, "the plan's counts (pr-flow 0.45.0)");
  const h = { at: "2026-12-04T12:00:00Z", side: "author", to: "octocat", outcome: "done", reason: "round settled", error: null };
  assert.deepEqual(recordOf({ auto_handback: h }).autoHandback, h, "pr-flow's own hand-back at this head (0.55.0)");
  const at = { state: "plan", plan_url: "https://github.com/o/r/pull/605#issuecomment-1", at: "2026-12-06T09:00:00Z" };
  assert.deepEqual(recordOf({ atlantis: at }).atlantis, at, "where Atlantis stands on the head (0.56.0)");
  assert.deepEqual(fromListing({ sections: [] }), { records: {}, me: null, warnings: [] }, "an empty queue needs no records either");
});

test("with an older pr-flow, the board reads as before: no --no-save, records from its state folder", () => {
  for (const caps of [new Set(), new Set(["nosave"]), new Set(["facts"])]) {
    assert.deepEqual(queueArgs(caps), { facts: false, args: ["queue", "--format", "json"] });
  }
  assert.equal(fromListing({ sections: [{ items: [{ key: "o/r#1" }] }] }), null, "items without facts: read the records");
});

test("later from the board hides a PR until the next working day's morning; other verbs go as typed", async () => {
  const { shorthandFor } = await import("../../lib/prflow.js");
  const day = (d) => new Date(2026, 10, d, 15, 0); // Nov 2026: the 16th is a Monday
  assert.equal(shorthandFor("later", "acme-api#506", day(16)), "later acme-api#506 tomorrow");
  assert.equal(shorthandFor("later", "acme-api#506", day(19)), "later acme-api#506 tomorrow", "Thursday: Friday");
  assert.equal(shorthandFor("later", "acme-api#506", day(20)), "later acme-api#506 mon", "Friday: Monday");
  assert.equal(shorthandFor("later", "acme-api#506", day(21)), "later acme-api#506 mon", "Saturday: Monday");
  assert.equal(shorthandFor("later", "acme-api#506", day(22)), "later acme-api#506 tomorrow", "Sunday: Monday");
  assert.equal(shorthandFor("ignore", "acme-api#506"), "ignore acme-api#506");
});

test("a new PR tab starts from pr-flow's prompt when there is one, else from the typed shorthand", async () => {
  const { newTab } = await import("../../lib/prflow.js");
  const prompt = "You are picking up one pull request…\nTask (fix): …";
  assert.deepEqual(newTab("acme/api#7", { space: "s1", folder: "/c/api", text: "/pr-flow:inbox fix api#7", start: prompt }),
    { name: "PR #7", space: "s1", folder: "/c/api", argv: ["claude", prompt], focus: true });
  assert.deepEqual(newTab("acme/api#7", { space: null, folder: null, text: "/pr-flow:inbox fix api#7", start: null }),
    { name: "PR #7", argv: ["claude"], task: "/pr-flow:inbox fix api#7", focus: true });
  // pr-flow with `round-end`: the tab's Claude runs with PR_FLOW_HOST=pr-board (tab.new takes no environment).
  assert.deepEqual(newTab("acme/api#7", { folder: "/c/api", start: prompt, host: true }).argv, ["env", "PR_FLOW_HOST=pr-board", "claude", prompt]);
  assert.deepEqual(newTab("acme/api#7", { text: "/pr-flow:inbox fix api#7", host: true }),
    { name: "PR #7", argv: ["env", "PR_FLOW_HOST=pr-board", "claude"], task: "/pr-flow:inbox fix api#7", focus: true });
});

test("a PR tab opens in the PR space; with pr-flow on another machine and no PR space there, in a new one there", async () => {
  const { tabCommand } = await import("../../lib/prflow.js");
  const tab = { name: "api#7", folder: "/c/api", argv: ["claude"] };
  assert.deepEqual(tabCommand(tab, { space: "s1" }), ["tab.new", { space: "s1", focus: true, ...tab }]);
  assert.deepEqual(tabCommand(tab, {}), ["tab.new", { focus: true, ...tab }], "this computer, no PR space: the space shown");
  assert.deepEqual(tabCommand(tab, { space: "box/s2", on: "box" }), ["tab.new", { space: "box/s2", focus: true, ...tab }]);
  assert.deepEqual(tabCommand(tab, { on: "box", spaceName: "Reviews" }),
    ["space.new", { name: "Reviews", machine: "box", tab: "api#7", focus: true, folder: "/c/api", argv: ["claude"] }]);
});

test("a tab to talk about a PR starts from its context and takes no action", async () => {
  const { talkPrompt } = await import("../../lib/prflow.js");
  const row = { title: "Login form", url: "https://github.com/acme/acme-api/pull/506", role: "reviewer", rec: { headRef: "login-form", baseRef: "main" } };
  const p = talkPrompt("acme/acme-api#506", row, "/c/acme-api");
  assert.match(p, /^Let's talk about pull request acme-api#506: "Login form" \(https:\/\/github.com\/acme\/acme-api\/pull\/506\)\./);
  assert.match(p, /I'm a reviewer on it\.\nIts branch is login-form, into main\.\nThis folder is a checkout of acme\/acme-api/);
  assert.match(p, /gh pr view 506 --comments, gh pr diff 506/);
  assert.match(p, /conversation only: don't post/);
  const bare = talkPrompt("acme/acme-api#7", { role: "author" }, null);
  assert.match(bare, /\(https:\/\/github.com\/acme\/acme-api\/pull\/7\)\.\nIt's my PR\.\nThere's no local checkout of acme\/acme-api; use gh \(`--repo acme\/acme-api`\)\./);
});

test("where a moving card goes, in a few words", () => {
  assert.equal(placeText(row("WAITING", {}, { author: "vic" }), "me"), "Waiting on vic");
  assert.equal(placeText(row("NEEDS_YOU"), "me"), "Review", "every step of a review is under Review");
  assert.equal(placeText(row("MY_MERGE", { role: "author" }), "me"), "Merge");
  assert.equal(placeText(row("SNOOZED"), "me"), "Later");
  assert.equal(placeText(row("MY_PENDING", { role: "author" }, { author: "me", requested: ["ann"] }), "me"), "Waiting on ann");
});

test("saidAlready: a reason that only restates the card's next step", async () => {
  const { saidAlready } = await import("../../mods/pr-board/model.js");
  assert.equal(saidAlready("approved, CI green", "merge · 1 approved · ci green"), true);
  assert.equal(saidAlready("reviewed at current head", "Reviewed at the current head: waiting for the author · 2 medium open"), true);
  assert.equal(saidAlready("PR is a draft", "Waiting for CI and bots to settle · PR is a draft · conflicts"), true);
  assert.equal(saidAlready("re-review: head moved since abc1234", "Re-review what changed since abc1234"), false);
  assert.equal(saidAlready("approved", "merge · CI green"), false);
  assert.equal(saidAlready("", "anything"), false);
});

test("waitingOn: Later says whose PR and when it comes back; Dormant whose and how long idle", async () => {
  const { waitingOn, backAt } = await import("../../mods/pr-board/model.js");
  const now = Date.parse("2026-11-20T12:00:00Z");
  const later = { key: "acme/web#67", role: "reviewer", stage: "SNOOZED", rec: { author: "alice", reasons: ["snoozed until 2026-11-30T12:00:00.000Z"] },
    move: { group: "later", label: "later", waiting_on: null }, next_step: { text: "Later: back at 2026-11-30T12:00:00.000Z · CI failing", problem: false }, actions: [] };
  assert.equal(backAt(later), Date.parse("2026-11-30T12:00:00Z"));
  assert.deepEqual([waitingOn(later, "me", now).who, waitingOn(later, "me", now).since], ["alice", "in 10d"]);
  const dormant = { key: "acme/web#9", role: "author", stage: "MY_DORMANT", rec: { author: "me", updated: "2026-08-20T12:00:00Z" },
    move: { group: "dormant", label: "dormant", waiting_on: null }, next_step: { text: "No activity since …", problem: false }, actions: [] };
  assert.deepEqual([waitingOn(dormant, "me", now).who, waitingOn(dormant, "me", now).since], ["you", "92d"]);
});

test("a draft whose fix round is done with nothing open says so, not 'Self-check, then mark ready'", () => {
  const done = { fixPlan: { state: "done", items: 2, fix: 2 }, open: {} };
  assert.equal(nextStep(row("MY_DRAFT", {}, done)).text, "Fix round done · 2 fixed: mark ready and ask for reviews");
  assert.equal(nextStep(row("MY_DRAFT", {}, { ...done, open: { high: 1 } })).text, "Self-check, then mark ready and ask for reviews", "a finding still open");
  assert.equal(nextStep(row("MY_DRAFT", {}, { ...done, fixPlan: { state: "waiting", items: 2, fix: 2 } })).text, "Self-check, then mark ready and ask for reviews");
  const view = { move: { group: "you", label: "Get ready", order: 8, waiting_on: null }, actions: [] };
  assert.equal(nextStep(row("MY_DRAFT", { ...view, next_step: { text: "Self-check, then mark ready and ask for reviews", problem: false } }, done)).text,
    "Fix round done · 2 fixed: mark ready and ask for reviews", "pr-flow's generic sentence replaced");
  assert.equal(nextStep(row("MY_DRAFT", { ...view, next_step: { text: "Fixed 2 since the self-check · mark ready", problem: false } }, done)).text,
    "Fixed 2 since the self-check · mark ready", "pr-flow's own word once it says more");
});

test("pr-flow's oneround: a self-check on your own PR is offered as one fix round, the background check a quiet word; picked items go alone", async () => {
  const { oneRound, goWords, verbPlan } = await import("../../mods/pr-board/lib/prflow.js");
  const { actionsFor } = await import("../../mods/pr-board/model.js");
  const one = new Set(["oneround"]);
  const draft = [
    { verb: "ready", label: "Mark ready", kind: "session", role: "primary", outward: true, confirm: "Mark ready?", disabled_reason: null },
    { verb: "check", label: "Self-check", kind: "job", role: "alternative", outward: false, confirm: null, disabled_reason: null },
    { verb: "later", label: "Later", kind: "script", role: "housekeeping", outward: false, confirm: null, disabled_reason: null },
  ];
  assert.equal(oneRound(draft, "author", new Set()), draft, "an older pr-flow: as it gives them");
  assert.equal(oneRound(draft, "reviewer", one), draft, "a colleague's PR: as it gives them");
  const got = oneRound(draft, "author", one);
  assert.deepEqual(got.map((a) => [a.verb, a.role, a.label]), [["ready", "primary", "Mark ready"], ["fix", "alternative", "Fix round"], ["later", "housekeeping", "Later"], ["check", "housekeeping", "Self-check only"]]);
  const row = { role: "author", stage: "MY_DRAFT", move: { group: "you", label: "Get ready" }, next_step: { text: "x", problem: false }, actions: got };
  assert.deepEqual(actionsFor(row), { main: "ready", also: ["fix"], keep: ["later", "check"] });
  assert.equal(verbPlan(row, "fix").kind, "agent", "a session: the PR's agent tab");
  const withFix = [{ ...draft[0], verb: "fix", label: "Fix" }, draft[1]];
  assert.deepEqual(oneRound(withFix, "author", one).map((a) => [a.verb, a.role]), [["fix", "primary"], ["check", "housekeeping"]], "fix offered already: check only quiet");

  const items = ["T1", "F1", "F2", "F3"].map((id) => ({ id }));
  assert.equal(goWords(items, null), "go");
  assert.equal(goWords(items, new Set(["T1", "F2"])), "go T1 F2");
  assert.equal(goWords(items, new Set(["T1", "F1", "F2"])), "go except F3");
  assert.equal(goWords(items, new Set(["T1", "F1", "F2", "F3"])), "go", "all picked: the whole plan");
});

test("an approved PR's Atlantis step drops the plan's URL: the card links it", () => {
  const view = { move: { group: "you", label: "Merge", order: 6, waiting_on: null }, actions: [],
    next_step: { text: "Approved: apply with Atlantis (plan: https://github.com/o/r/pull/605#issuecomment-1)", problem: false } };
  assert.equal(nextStep(row("MY_MERGE", view, {})).text, "Approved: apply with Atlantis");
});

// ---------- a session verb's question (herdr-010)
import { sessionWaits, sentOf, newSinceFix, roundEndOf, agentWaits, decisionOf, jobRoundEnd } from "../../mods/pr-board/model.js";

const viewRow = (over = {}) => ({
  key: "o/r#30", short: "r#30", role: "author", stage: "MY_FEEDBACK", tab: "idle",
  move: { group: "you", label: "Answer feedback", order: 4 }, next_step: { text: "Answer comments from vic · 2 open threads for you", problem: false },
  actions: [{ verb: "fix", role: "primary", kind: "session", disabled_reason: null }, { verb: "later", role: "housekeeping", kind: "script" }],
  rec: { headSha: "326c1b724299ff4a5b2cc8db15f9660f1fe3b0e1", updated: "2026-12-06T23:41:30Z", fixPlan: null },
  ...over,
});

test("a fix sent to an idle tab, nothing changed since: the card says the plan waits in its tab, no Fix button", () => {
  const base = viewRow();
  const row = { ...base, sent: sentOf("fix", base), rec: { ...base.rec, fixPlan: { state: "dropped", items: 3, fix: 1, sha: base.rec.headSha } } };
  assert.equal(sessionWaits(row), true);
  assert.deepEqual(moveOf(row).slice(0, 2), ["you", "Answer its agent"]);
  assert.equal(nextStep(row).text, "Fix plan ready · 3 items (1 fix): go? in its tab");
  assert.equal(actionsFor(row).main, null);
});

test("a merge sent and waiting at its yes: Merge waits for your answer", () => {
  const base = viewRow({ stage: "MY_MERGE", move: { group: "you", label: "Merge", order: 6 }, actions: [{ verb: "merge", role: "primary", kind: "session" }] });
  const row = { ...base, sent: sentOf("merge", base) };
  assert.equal(nextStep(row).text, "Merge waits for your answer in its tab");
});

test("the session's question is over once the PR moved on: a push, new comments, another stage, a busy tab, or 12 hours", () => {
  const base = viewRow(), sent = sentOf("fix", base, 1000);
  const at = (over) => sessionWaits({ ...base, sent, ...over }, 2000);
  assert.equal(at({ rec: { ...base.rec, headSha: "7a7338766ace" } }), false);
  assert.equal(at({ rec: { ...base.rec, updated: "2026-12-07T06:40:07Z" } }), false);
  assert.equal(at({ stage: "MY_PENDING" }), false);
  assert.equal(at({ tab: "working" }), false);
  assert.equal(at({ tab: null }), false);
  assert.equal(sessionWaits({ ...base, sent }, 1000 + 13 * 3600 * 1000), false);
  assert.equal(at({}), true);
});

// pr-flow 0.68.0 (capability `round-end`): every round on a PR records how it ended.
const endRow = (end, over = {}) => {
  const base = viewRow({ stage: "MY_PENDING", move: { group: "waiting", label: "Waiting for review", order: 8 }, next_step: { text: "Waiting for vic's review", problem: false },
    actions: [{ verb: "ping", role: "primary", kind: "script" }, { verb: "ready", role: "alternative", kind: "session" }, { verb: "later", role: "housekeeping", kind: "script" }], ...over });
  const sent = { ...sentOf("fix", viewRow(), Date.now() - 60000), head: "0ld0ld0ld0ld" };
  return { ...base, sent, rec: { ...base.rec, roundEnd: end && { at: new Date().toISOString(), sha: base.rec.headSha.slice(0, 12), run: "session-3fa9c1", host: "pr-board", status: "done", next: null, questions: [], reason: null, summary: null, ...end } } };
};

test("a round that ended done: the card shows its summary and next verb, and the verb leads", () => {
  const row = endRow({ next: "ready", summary: "fixed both self-check findings in 326c1b7" });
  assert.equal(sessionWaits(row), false);
  assert.equal(agentWaits(row), false);
  assert.deepEqual(nextStep(row), { text: "fixed both self-check findings in 326c1b7 · next: ready 30", problem: false });
  assert.deepEqual(actionsFor(row), { main: "ready", also: ["ping"], keep: ["later"] });
  // Even where pr-flow's stage still says its agent is at it, the round is over.
  assert.equal(agentWaits(endRow({ next: "ready" }, { stage: "MY_BUSY" })), false);
});

test("a round that ended at a decision: it waits for your answer in its tab, with the question and its options", () => {
  const row = endRow({ status: "decision", questions: [{ text: "Mark it ready?", options: ["keep draft", "ready"], default: "ready" }] });
  assert.equal(sessionWaits(row), true);
  assert.equal(nextStep(row).text, "Fix asks: Mark it ready?");
  // Its options are the open card's choices, the default first.
  assert.deepEqual(decisionOf(row), { text: "Mark it ready?", options: ["ready", "keep draft"], default: "ready" });
  assert.equal(actionsFor(row).main, null);
  // A question without options: answered in the tab.
  const free = endRow({ status: "decision", questions: [{ text: "Which base branch?", options: [], default: null }] });
  assert.equal(nextStep(free).text, "Fix asks: Which base branch? (answer in its tab)");
  assert.deepEqual(decisionOf(free).options, []);
  // Not waiting (the tab works again): no choices.
  assert.equal(decisionOf({ ...row, tab: "working" }), null);
});

test("a job's round that ended blocked or failed: why, as a problem, unless pr-flow's next step says it", () => {
  const job = (end, over = {}) => {
    const row = endRow({ run: "job-20261210-101500-autofix-30-a1b2", ...end }, over);
    return { ...row, sent: undefined };
  };
  const stopped = job({ status: "blocked", reason: "a human comment needs you" });
  assert.deepEqual(jobRoundEnd(stopped), { verb: "autofix", status: "blocked", reason: "a human comment needs you" });
  assert.deepEqual(nextStep(stopped), { text: "Auto fix stopped: a human comment needs you", problem: true });
  assert.deepEqual(nextStep(job({ status: "failed", reason: "the runner died", run: "job-20261210-101500-review-30-a1b2" })), { text: "Review failed: the runner died", problem: true });
  // pr-flow's next step says it already; a done job; a job at it again; another head: nothing added.
  assert.equal(nextStep(job({ status: "blocked", reason: "a human comment needs you" }, { next_step: { text: "auto fix stopped: a human comment needs you", problem: true } })).text, "auto fix stopped: a human comment needs you");
  assert.equal(jobRoundEnd(job({ status: "done", next: "ready" })), null);
  assert.equal(jobRoundEnd({ ...stopped, job: "job-20261210-110000-review-30-c3d4" }), null);
  assert.equal(jobRoundEnd(job({ status: "blocked", reason: "x", sha: "7a7338766ace" })), null);
  // A job's round end is not taken for the session the board sent a verb to.
  assert.equal(roundEndOf({ ...stopped, sent: endRow({}).sent }), null);
});

test("a round that ended blocked or failed: why, as a problem on your own PR; nothing waits", () => {
  const blocked = endRow({ status: "blocked", reason: "push rejected: the branch moved" });
  assert.equal(sessionWaits(blocked), false);
  assert.deepEqual(nextStep(blocked), { text: "Fix is blocked: push rejected: the branch moved", problem: true });
  assert.equal(actionsFor(blocked).main, "ping");
  assert.deepEqual(nextStep(endRow({ status: "failed", reason: "the runner died" })), { text: "Fix failed: the runner died", problem: true });
});

test("a stale round end (another head, or from before the verb was sent) changes nothing", () => {
  const moved = endRow({ next: "ready", sha: "7a7338766ace" });
  assert.equal(roundEndOf(moved), null);
  assert.equal(nextStep(moved).text, "Waiting for vic's review");
  const older = endRow({ next: "ready" });
  older.rec.roundEnd.at = new Date(Date.now() - 3600000).toISOString();
  assert.equal(roundEndOf(older), null);
  assert.equal(actionsFor(older).main, "ping");
});

test("an older pr-flow (no facts.round_end): the session waits as before", () => {
  const base = viewRow({ stage: "MY_MERGE", move: { group: "you", label: "Merge", order: 6 }, actions: [{ verb: "merge", role: "primary", kind: "session" }] });
  const row = { ...base, sent: sentOf("merge", base) };
  assert.equal(recordOf({ head_sha: "abc" }).roundEnd, null);
  assert.equal(recordOf({ head_sha: "abc", handoff: { next: "ready" } }).roundEnd, null, "the draft handoff field is not read");
  assert.equal(roundEndOf(row), null);
  assert.equal(nextStep(row).text, "Merge waits for your answer in its tab");
});

test("feedback after a finished fix round says it's new since your fix (until pr-flow says so itself)", () => {
  const row = viewRow({ rec: { ...viewRow().rec, fixPlan: { state: "done", items: 3, fix: 1 } }, tab: null });
  assert.equal(newSinceFix(row), true);
  assert.equal(nextStep(row).text, "New since your fix · Answer comments from vic · 2 open threads for you");
  assert.equal(nextStep({ ...row, next_step: { text: "Copilot reviewed your fix · 2 new threads" } }).text, "Copilot reviewed your fix · 2 new threads");
  assert.equal(newSinceFix({ ...row, rec: { ...row.rec, fixPlan: { state: "going" } } }), false);
  // pr-flow 0.66.0 (new-since-round) says it itself, or says it isn't new: nothing added either way.
  assert.equal(newSinceFix({ ...row, rec: { ...row.rec, newSinceRound: null } }), false);
  assert.equal(nextStep({ ...row, rec: { ...row.rec, newSinceRound: { who: ["copilot-pull-request-reviewer"], threads: 2 } }, next_step: { text: "Copilot reviewed your fix · 2 new threads" } }).text, "Copilot reviewed your fix · 2 new threads");
});

// ---------- merge as a script (pr-flow 0.65.0, merge-script)
const { mergeConfirm, verbPlan: planOfVerb, scriptMerge } = await import("../../lib/prflow.js");

test("a ready merge: pr-flow's question with the checklist, pinned to the checked head", () => {
  const check = { ready: true, head: "abc123", method: "merge", bypass: null, items: [{ ok: true, text: "checks green" }, { ok: null, text: "2 base commits since the last green run" }] };
  const c = mergeConfirm(check, "Merge r#287 on GitHub with a merge commit?", "old");
  assert.equal(c.text, "Merge r#287 on GitHub with a merge commit?");
  assert.deepEqual(c.lines.map((l) => l.text), ["✔ checks green", "! 2 base commits since the last green run"]);
  assert.equal(c.ready, true); assert.equal(c.head, "abc123");
});

test("a blocked merge says what blocks (the ✔ lines left out); only bypassable rules: its agent tab", () => {
  const check = { ready: false, head: "abc", bypass: null, items: [{ ok: true, text: "approved" }, { ok: false, text: "behind main" }] };
  assert.deepEqual(mergeConfirm(check, "Merge?").lines.map((l) => l.text), ["✘ behind main"]);
  assert.equal(mergeConfirm(check, "Merge?").ready, false);
  assert.match(mergeConfirm({ ...check, bypass: "ruleset" }, "Merge?").text, /bypass.*ruleset/);
  assert.equal(mergeConfirm(null, "Merge?", "h").ready, true, "no checklist: pr-flow's question, and act checks again");
});

test("merge is a script only where pr-flow's view says so, with its head", () => {
  const row = { key: "o/r#1", actions: [{ verb: "merge", kind: "script", role: "primary", confirm: "Merge r#1?", head: "abc" }] };
  const p = planOfVerb(row, "merge");
  assert.equal(scriptMerge("merge", p), true); assert.equal(p.head, "abc");
  assert.equal(scriptMerge("merge", planOfVerb({ key: "o/r#1", actions: [{ verb: "merge", kind: "session", role: "primary" }] }, "merge")), false);
});

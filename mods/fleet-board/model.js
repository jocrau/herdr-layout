// Fleet board: what the views compute from a snapshot, with no Herdr or UI imports (tests import it).
import { TYPE } from "./lib/type.js";

export const STEPS = ["implement", "fix", "review", "check", "merge"];
export const VIEWS = [{ id: "board", label: "Board" }, { id: "lanes", label: "Lanes" }];
// Lanes' time window: "fit" spans the run from its first step to now (or its last activity), filling the width.
export const SPANS = ["fit", ...[1, 4, 12, 48, 168].map((h) => h * 3600000)];
// A window pinned in the past ({ from, to }, epoch ms) is at least this long.
export const MIN_WINDOW = 120000;
export const IDLE_POLL = 60000; // the watch is the main signal; this catches what it misses
export const REMOTE_POLL = 15000; // the fleet on another machine: no watch, the run on screen is read this often
export const SCAN_EVERY = 60000; // the run list is read (`fleet runs --json`, cheap) this often
export const DIRTY_EVERY = 15000; // another run whose files changed is read again at most this often
export const HIDDEN_CHECK = 120000; // hidden, the pane still looks this often for new waits (one cheap read)
export const MIN_GAP = 15000; // at most one `fleet status --json` per this many ms (a busy wave writes often)
export const TAIL_EVERY = 4000; // the tail panel re-reads an active bead's `fleet tail` this often
// The panel's own sizes (TAIL_LINE, TAIL_LINES, TAIL_MIN) are in lib/tailpanel.js, shared with pr-board.

// `fleet tail`'s lines as the tail panel (lib/tailpanel.js) draws them: the session (implement-0, review-1) as the
// dim label in front, an attempt's start and a result as marks. The key is the whole line (a click wraps it).
export function fleetTailLines(lines) {
  return lines.map((l) => {
    const m = l.match(/^(\S+-\d+)(\s+)(.*)$/), text = m ? m[3] : l;
    return { label: m ? m[1] : null, text, kind: /^(--- attempt|result )/.test(text) ? "mark" : "text", key: l };
  });
}

// Sections of the board, most urgent first.
export const SECTIONS = [
  { state: "parked", label: "Needs you" },
  { state: "running", label: "Running" },
  { state: "interrupted", label: "Interrupted" },
  { state: "waiting for CI", label: "Waiting on GitHub" },
  { state: "queued", label: "Queued" },
  { state: "blocked", label: "Blocked" },
  // Dropped beads are closed too (out of the epic's scope): they fold away with the merged ones.
  { state: "done", also: "dropped", label: "Done", fold: true },
];

// One row size for every view (Board, Lanes), so a bead's row keeps its height and its id its place
// when you switch: the row's height, the id's size, the title's, and the small print's.
export const ROW = { h: 24, id: TYPE.body, text: TYPE.meta, small: TYPE.label }; // text sizes from lib/type.js

export const OK = new Set(["pass", "done", "merged"]);
export const BAD = new Set(["fail", "changes"]);
// Gate actions run from here (they only show something, or wait for you to type); the rest are copied.
// A gate's command as words, only when every word is plain (no quotes, spaces or shell characters) and it
// is `fleet …` or `gh pr view …`: anything else is offered to copy, never run (the text comes from the run's JSON).
export const WORD = /^[A-Za-z0-9._:/=@+-]+$/;
export const wordsOf = (cmd) => {
  const w = String(cmd ?? "").trim().split(/ +/);
  return w.every((x) => WORD.test(x)) && (w[0] === "fleet" && w.length > 1 || (w[0] === "gh" && w[1] === "pr" && w[2] === "view")) ? w : null;
};
// Read-only looks run at once, in a terminal; everything else asks first.
export const readOnly = (w) => w[0] === "gh" || ["answer", "session", "diff", "tail"].includes(w[1]) || (w[1] === "gate" && w[2] === "show");
// One word for a shell line.
export const shq = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

// Lanes groups the steps into three phases, drawn as three shades of one colour from faint to strong, so a
// bead darkens as it moves along: build (implement, check, fix), review, land (merge, CI). Colour beyond that is
// only for exceptions (red: sent back, waiting for you now; a wait you answered is grey). The tooltip still names the step.
// What a step does, as Lanes and the details draw it: colour says what (a theme colour's name), height says who.
// An agent's steps (agent: true, the AGENT_STEPS below) are full bars; checks and the merge, which take no
// agent, thin lines. A fix is implementing again (the red tick before it says it was sent back).
export const PHASES = [
  { id: "implement", label: "implement", steps: ["implement", "fix"], color: "accent", agent: true },
  { id: "check", label: "check", steps: ["check", "prepare", "coverage"], color: "muted", agent: false },
  { id: "review", label: "review", steps: ["review"], color: "violet", agent: true },
  { id: "merge", label: "merge", steps: ["merge"], color: "ansi2", agent: false },
];
// A step this board doesn't know yet: drawn as a check (no agent assumed).
export const phaseOf = (step) => PHASES.find((p) => p.steps.includes(step)) ?? PHASES[1];

export function dur(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) return "-";
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h${String(m % 60).padStart(2, "0")}` : `${Math.floor(h / 24)}d${h % 24}h`;
}
export const spanLabel = (ms) => (ms === "fit" ? "fit" : ms >= 86400000 ? `${ms / 86400000}d` : `${ms / 3600000}h`);
// Lanes' window pinned in the past ({ from, to }): kept at least MIN_WINDOW long, never past `head` (now while
// the run is live, else its last activity) and starting at most a little before the run's first step (`start`).
export function clampWindow(w, start, head) {
  const most = Math.max(MIN_WINDOW, (head - start) * 1.1);
  const span = Math.min(most, Math.max(MIN_WINDOW, w.to - w.from));
  const lo = start - span * 0.05;
  let to = Math.min(head, w.to), from = to - span;
  if (from < lo) { from = lo; to = Math.min(head, from + span); }
  return { from, to };
}
// The window `factor` times as long, the time under `at` (0 the left edge, 1 the right) staying where it is.
export function zoomWindow(w, factor, at = 0.5) {
  const span = w.to - w.from, anchor = w.from + at * span, next = span * factor;
  return { from: anchor - at * next, to: anchor - at * next + next };
}
export const panWindow = (w, ms) => ({ from: w.from + ms, to: w.to + ms });
// Each wave's time: from its first step's start to its last step's end (a step still running ends at `head`).
export function waveRanges(beads, head) {
  const out = new Map();
  for (const b of beads) for (const h of b.history) {
    if (h.wave === null || h.wave === undefined || !Number.isFinite(h.start) || h.start <= 0) continue;
    const end = h.end ?? (h.outcome ? h.start : head), r = out.get(h.wave);
    if (!r) out.set(h.wave, { from: h.start, to: Math.max(h.start, end) });
    else { r.from = Math.min(r.from, h.start); r.to = Math.max(r.to, end); }
  }
  return out;
}
// A wave's window: its time with a little room on both sides, at least MIN_WINDOW.
export function waveWindow(r) {
  const span = Math.max(MIN_WINDOW, (r.to - r.from) * 1.1), mid = (r.from + r.to) / 2;
  return { from: mid - span / 2, to: mid + span / 2 };
}
// The wave before (dir -1) or after (dir 1) the time `at`, by when it started; null when there is none.
export function nextWave(ranges, at, dir) {
  const list = [...ranges].sort((a, b) => a[1].from - b[1].from);
  const hit = dir < 0 ? list.filter(([, r]) => r.from < at).at(-1) : list.find(([, r]) => r.from > at);
  return hit ? hit[0] : null;
}

// Agent steps take a worker (as agent-fleet counts workers); checks and merges run in the coordinator.
export const AGENT_STEPS = new Set(["implement", "review", "fix"]);
export const hm = (ms) => new Date(ms).toTimeString().slice(0, 5);

// Where a bead's time went: its steps (a running one ends now), the time between them (queued: waiting for a
// worker, or for the next wave), agent and check time, and its rounds (0 the build, then one per fix).
export function timeline(b, now) {
  const segs = b.history.map((h) => {
    const live = h.end === null && !h.outcome && b.state === "running";
    // A step with no recorded start (a merge) is the moment it ended: the time before it was a wait, not work.
    return h.guessed && h.end ? { ...h, live, start: h.end, to: h.end } : { ...h, live, to: h.end ?? (live ? now : h.start) };
  });
  if (!segs.length) return null;
  const from = segs[0].start, to = Math.max(...segs.map((x) => x.to));
  let agents = 0, checks = 0, busy = 0, end = from, prev = null;
  const parts = [];
  for (const x of segs) {
    const d = Math.max(0, x.to - x.start);
    if (AGENT_STEPS.has(x.step)) agents += d; else checks += d;
    if (x.start - end >= 60000) parts.push({ gap: true, ms: x.start - end, from: end, to: x.start, waves: prev && prev.wave !== x.wave ? [prev.wave, x.wave] : null });
    busy += Math.max(x.to, end) - Math.max(x.start, end); end = Math.max(end, x.to);
    parts.push({ step: x, ms: d });
    prev = x;
  }
  const rounds = [];
  for (const x of segs) {
    let r = rounds.at(-1);
    if (!r || r.round !== x.round) rounds.push((r = { round: x.round, steps: [], cost: 0 }));
    r.steps.push(x); r.cost += x.cost ?? 0;
  }
  // The time it waited for you (its gates, overlaps counted once), out of the time between steps.
  let you = 0, upTo = from;
  for (const g of [...(b.gates ?? [])].sort((x, y) => x.opened - y.opened)) {
    const a = Math.max(g.opened, upTo, from), z = Math.min(g.resolved ?? now, to);
    if (z > a) { you += z - a; upTo = z; }
  }
  const idle = Math.max(0, to - from - busy);
  return { from, to, wall: to - from, agents, checks, you: Math.min(you, idle), queued: Math.max(0, idle - you), parts, rounds, live: segs.some((x) => x.live) };
}

// A bead's events worth a line in its details (fleet events, grepped for its id): what each says, and how it reads.
// `id` the bead; null for an event that isn't worth a line.
export function eventNote(e, id) {
  const d = e.detail ?? {}, mine = e.bead === id;
  const n = (xs) => (xs?.length ?? 0);
  switch (e.type) {
    case "merge.rebased": return mine ? { text: `rebased onto the epic branch${n(d.merged) ? ` (${n(d.merged)} merged since)` : ""}`, tip: (d.merged ?? []).join(", ") } : null;
    case "merge.pr": return mine ? { text: `opened PR #${d.pr}` } : null;
    case "merge.conflict": return mine ? { text: "merge conflict", tone: "bad", tip: d.error, why: "a merge conflict" } : null;
    case "merge.ci_failed": return mine ? { text: `CI failed${d.error ? `: ${String(d.error).replace(/^failing CI checks:\s*/, "")}` : ""}`, tone: "bad", tip: d.error, why: "CI failed" } : null;
    case "merge.reentered": return mine ? { text: "back in the merge queue" } : null;
    case "check.restarted": return mine ? { text: "check restarted: the epic branch moved", tone: "warn", tip: d.why } : null;
    case "checks.proposed": return mine ? { text: "proposed checks", tip: (d.commands ?? []).join("\n") } : null;
    case "bead.created": return d.from === id ? { text: `filed follow-up ${e.bead}`, tip: d.title, ref: e.bead } : null;
    case "bead.followup_attached": return d.from === id ? { text: `added to follow-up ${e.bead}`, tip: d.title, ref: e.bead } : null;
    case "bead.change_proposed": return d.from === id || mine ? { text: "proposed a change to the bead", tip: d.why } : null;
    case "bead.waits_for": return mine ? { text: `waits for ${(d.beads ?? []).join(", ")}` } : null;
    case "bead.resumed": return mine ? { text: `went on${n(d.waited_for) ? ` after ${d.waited_for.join(", ")}` : ""}${d.how ? ` (${d.how})` : ""}` } : null;
    case "bead.dropped": return mine ? { text: `dropped${d.why ? `: ${d.why}` : ""}`, tone: "bad" } : null;
    case "person.code": return mine ? { text: "you committed outside the steps", tone: "you" } : null;
    case "train.started": return (d.beads ?? []).includes(id) ? { text: n(d.beads) > 1 ? `in a merge train with ${n(d.beads) - 1} more` : "in a merge train", tip: d.beads.join(", ") } : null;
    case "train.landed": return (d.beads ?? []).includes(id) ? { text: "its train landed" } : null;
    default: return null;
  }
}

// The bead's life as one list for its details, oldest first, in sections per round (the build, then each fix
// round, headed by what sent it back): its steps, each wait for you (its gates), the fleet's events about it and,
// for a minute or more between them, what the time went to. `events`: its fleet events (parsed), or [].
// Rows: { kind: "step"|"gate"|"note"|"gap", at, ms?, … }; a step carries `session` (fleet tail's label).
export function story(b, events, now) {
  const tl = timeline(b, now);
  if (!tl) return null;
  const segs = tl.rounds.flatMap((r) => r.steps);
  const finished = (events ?? []).filter((e) => e.type === "step.finished" || e.type === "step.started");
  // Turns and effort from step.started / step.finished: the same step and round, at its start or end (±10 s).
  const near = (type, x, at) => finished.find((e) => e.type === type && e.bead === b.id && e.step === x.step && e.round === x.round && Math.abs(Date.parse(e.ts) - at) < 10000);
  const rows = [];
  let seenReview = false;
  segs.forEach((x, i) => {
    // A check after the review (no fix or implement since): checked again before the merge, on the newer epic branch.
    const recheck = x.step === "check" && seenReview;
    if (x.step === "review") seenReview = true;
    if (AGENT_STEPS.has(x.step) && x.step !== "review") seenReview = false;
    const done = x.live ? null : near("step.finished", x, x.to), started = near("step.started", x, x.start);
    rows.push({ kind: "step", at: x.start, ms: x.guessed ? null : x.to - x.start, end: x.to, step: x, i, recheck,
      turns: done?.detail?.turns ?? null, effort: started?.detail?.effort ?? null,
      session: x.step === "merge" ? null : `${x.step}-${x.round ?? 0}` });
  });
  for (const g of b.gates ?? []) rows.push({ kind: "gate", at: g.opened, ms: (g.resolved ?? now) - g.opened, end: g.resolved ?? now, gate: g, open: g.resolved === null });
  for (const e of events ?? []) {
    const note = eventNote(e, b.id), at = Date.parse(e.ts);
    if (note && Number.isFinite(at)) rows.push({ kind: "note", at, end: at, ...note });
  }
  rows.sort((x, y) => x.at - y.at || (x.kind === "step" ? 1 : 0) - (y.kind === "step" ? 1 : 0));
  // What the time between busy rows went to: a minute or more gets its own row.
  const out = [];
  let end = null, lastStep = null;
  for (const r of rows) {
    if (r.kind !== "note" && end !== null && r.at - end >= 60000) {
      const nextStep = r.kind === "step" ? r.step : null;
      const text = r.kind === "gate" ? "until it asked you"
        : nextStep && lastStep && nextStep.wave !== lastStep.wave ? `until wave ${nextStep.wave}`
        : nextStep?.step === "merge" ? "until it merged" : "for a worker";
      out.push({ kind: "gap", at: end, ms: r.at - end, end: r.at, text });
    }
    out.push(r);
    if (r.kind !== "note") end = Math.max(end ?? r.end, r.end);
    if (r.kind === "step") lastStep = r.step;
  }
  // A review's verdict, from what came next: a fix with nothing else sending it back asked for changes.
  out.forEach((r, k) => {
    if (r.kind !== "step" || r.step.step !== "review" || r.step.live || (r.step.outcome && r.step.outcome !== "done")) return;
    const after = out.slice(k + 1), next = after.findIndex((x) => x.kind === "step");
    const between = next < 0 ? after : after.slice(0, next);
    r.verdict = next < 0 ? null : after[next].step.step === "fix" && !between.some((x) => x.why || (x.kind === "gate" && x.gate.how === "answered"))
      ? "asked for changes" : "approved";
  });
  // Sections: a row belongs to the round of the last step that started by its time (rows before any step: the first).
  const sections = [];
  for (const r of out) {
    const round = r.kind === "step" ? r.step.round ?? 0 : sections.at(-1)?.round ?? segs[0].round ?? 0;
    let s = sections.at(-1);
    if (!s || (r.kind === "step" && s.round !== round)) sections.push((s = { round, rows: [], waves: new Set(), cost: 0, why: null }));
    s.rows.push(r);
    if (r.kind === "step") { s.waves.add(r.step.wave); s.cost += r.step.cost ?? 0; }
  }
  // Why a fix round started: the last thing in the section before that sent it back.
  for (let k = 1; k < sections.length; k++) {
    const prev = sections[k - 1].rows;
    for (let j = prev.length - 1; j >= 0; j--) {
      const r = prev[j];
      if (r.kind === "note" && r.why) { sections[k].why = r.why; break; }
      if (r.kind === "gate" && !r.open && r.gate.how === "answered") { sections[k].why = "your answer"; break; }
      if (r.kind === "step" && r.step.step === "check" && r.step.outcome && !OK.has(r.step.outcome)) { sections[k].why = r.recheck ? "the re-check failed" : "the check failed"; break; }
      if (r.kind === "step" && r.step.step === "review") { sections[k].why = "the review asked for changes"; break; }
      if (r.kind === "step" && r.step.outcome && !OK.has(r.step.outcome)) { sections[k].why = `${r.step.step} ${r.step.outcome.replace(/[-_]/g, " ")}`; break; }
    }
  }
  return { tl, sections };
}

// Each id as short as it reads: the epic's own beads without the epic (".12", ".snapshot"), others without
// the repository's prefix (acme-web-erd.8.16: "erd.8.16").
// A bead's id without what it shares with the epic's: the epic's own id (agent-fleet.status.3 → .3), the epic's
// parent (agent-fleet.mainprknown → mainprknown, for an epic agent-fleet.status), or the repo's prefix (acme-web-3 → 3).
export function shortener(epic) {
  const dot = epic.lastIndexOf("."), parent = dot > 0 ? epic.slice(0, dot + 1) : "";
  const dash = epic.lastIndexOf("-"), repo = dash > 0 ? epic.slice(0, dash + 1) : "";
  return (id) => (id.startsWith(epic + ".") ? id.slice(epic.length) : parent && id.startsWith(parent) && id.length > parent.length ? id.slice(parent.length)
    : repo && id.startsWith(repo) ? id.slice(repo.length) : id);
}

// Who waits for whom among the open beads; the critical path; how many each unblocks.
export function graph(beads) {
  const byId = new Map(beads.map((b) => [b.id, b]));
  const isOpen = (id) => byId.has(id) && !["done", "dropped"].includes(byId.get(id).state);
  const kids = new Map(beads.map((b) => [b.id, []]));
  for (const b of beads) for (const p of b.blockers) if (kids.has(p)) kids.get(p).push(b.id);
  const reach = new Map();
  const down = (id, seen) => {
    for (const k of kids.get(id) ?? []) if (!seen.has(k) && isOpen(k)) { seen.add(k); down(k, seen); }
    return seen;
  };
  for (const b of beads) reach.set(b.id, isOpen(b.id) ? down(b.id, new Set()).size : 0);
  const memo = new Map();
  const longest = (id, path = new Set()) => {
    if (memo.has(id)) return memo.get(id);
    if (path.has(id)) return [id]; // a cycle: stop
    path.add(id);
    let best = [];
    for (const k of kids.get(id) ?? []) if (isOpen(k)) { const c = longest(k, path); if (c.length > best.length) best = c; }
    path.delete(id);
    const chain = [id, ...best];
    memo.set(id, chain);
    return chain;
  };
  let chain = [];
  for (const b of beads) if (isOpen(b.id)) { const c = longest(b.id); if (c.length > chain.length) chain = c; }
  if (chain.length < 2) chain = [];
  return { byId, kids, reach, chain, critical: new Set(chain), isOpen };
}

// A gate's reason without the kind it starts with ("questions: How should…" -> "How should…").
export const gateText = (gate) => (gate?.reason ?? "").replace(new RegExp(`^${(gate?.shown ?? gate?.kind ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:\\s*`), "")
  .replace(/\s*\(https?:\/\/[^\s)]+\)/g, "") // "PR #278 (https://github.com/…/pull/278)": the PR is a button already
  .replace(/(?<![:/\w.])(?:~|\/[^\s/:]+)(?:\/[^\s/:]+)+\/([^\s/:]+)/g, "$1"); // a path as its file name (fleet gate show has it in full), never inside a URL
// A gate the agent asked something in (its questions), not one where a step failed and only wants a resume.
export const asks = (b) => b.state === "parked" && (b.gate?.questions ?? []).length > 0;

// Fix rounds (a round resumed in a later wave is still one round), and the fix sessions they took.
export const fixRounds = (b) => new Set(b.history.filter((h) => h.step === "fix").map((h) => h.round)).size;
export const fixSessions = (b) => b.history.filter((h) => h.step === "fix").length;
// Ids in reading order: .2 before .10.
export function natural(a, b) {
  const x = a.split(/(\d+)/), y = b.split(/(\d+)/);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    return i % 2 ? Number(x[i]) - Number(y[i]) : x[i] < y[i] ? -1 : 1;
  }
  return x.length - y.length;
}
// A bead between its last step and its merge, as Lanes draws it from that step's end to `head`, or null:
//   "ci": waiting for CI on its PR (from its merge step's start when it has one);
//   "train": in a merge train whose check runs (`train.status` anything but waiting for the next one);
//   "next": waiting for a train (queued at the merge step: agent-fleet holds it for the next train).
export const NEXT_TRAIN = "waits for the next train";
export function mergeWait(b, head) {
  const ci = b.state === "waiting for CI";
  if (!ci && !(b.state === "queued" && !b.merged_ref && (b.step === "merge" || b.train))) return null;
  const lastEnd = Math.max(0, ...b.history.map((h) => h.end ?? h.start).filter(Number.isFinite));
  const from = (ci ? b.history.filter((h) => h.step === "merge").at(-1)?.start : null) ?? (lastEnd || null);
  if (!from || from >= head) return null;
  const kind = ci ? "ci" : b.train && b.train.status !== NEXT_TRAIN ? "train" : "next";
  const others = (b.train?.with ?? []).join(", ");
  const text = kind === "ci" ? `waiting for CI${b.waiting_on ? `: ${b.waiting_on}` : ""}`
    : kind === "train" ? `in train${others ? ` with ${others}` : ""}, ${b.train.status || "check running"}`
    : `${NEXT_TRAIN}${others ? ` (${others}: check running)` : ""}`;
  return { from, to: head, kind, text };
}
export const mergedAt = (b) => b.history.filter((h) => h.step === "merge" && h.end).at(-1)?.end ?? 0;

// Text for a tooltip: wrapped on word boundaries, at most a few lines (shared: lib/tiptext.js).
export { tipText } from "./lib/tiptext.js";


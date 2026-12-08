// Running agent-fleet: `fleet status --json` and `fleet runs --json` for the board; snapshot.js reads their
// output. This file runs commands and reads the settings; it never changes the run.

import { exec } from "herdr";
import { readSettings, settingPath, codeDir } from "./lib/settings.js";
import { homeOn, pathOf, machineSetting } from "./lib/machine.js";
import { failure, parseSnapshot, parseRuns, epicPhase, currentStatus, approvalGates } from "./snapshot.js";

// Which `fleet` to run: "fleet" from the person's PATH, or the one named in the layout's settings,
// <appHome>/data/workbench.json ({"fleet": "/path/to/fleet"}), e.g. a checkout's scripts/fleet.
// data/fleet-board.json, where it was before, is still read.
// Read again after a minute, so an edit to the settings applies without reloading the layout.
// The fleet may live on another machine ("fleet_machine": a name from `hc machine ls`): then every fleet command
// runs there, with that machine's login PATH, as `fleet` from it ("fleet" in the settings is this computer's).
let where = null, whereAt = 0;
export async function fleetWhere() {
  if (where && Date.now() - whereAt < 60000) return where;
  const conf = await readSettings(), on = machineSetting(conf.fleet_machine);
  const h = on ? await homeOn(on) : null;
  let bin = "fleet";
  for (const file of on ? [] : ["workbench.json", "fleet-board.json"]) {
    const named = settingPath((file === "workbench.json" ? conf : await readSettings(file)).fleet);
    if (named) { bin = named; break; }
  }
  where = { bin, on, home: h, path: on ? await pathOf(on) : null };
  whereAt = Date.now();
  return where;
}
export async function fleetBin() { return (await fleetWhere()).bin; }
// The machine the fleet lives on, null for this computer.
export async function fleetMachine() { return (await fleetWhere()).on; }

// Runs `command` (`fleet` for the fleet named in the settings) where the fleet lives: { code, stdout, stderr }.
// There, with that machine's login PATH (fleet's own tools, gh and git, come from it too).
export async function fleetExec(command, args, { cwd, timeout } = {}) {
  const w = await fleetWhere(), cmd = command === "fleet" ? w.bin : command;
  if (!w.on) return exec(cmd, args, { cwd, timeout });
  return exec("/usr/bin/env", [...(w.path ? [`PATH=${w.path}`] : []), cmd, ...args], { cwd, timeout, on: w.on });
}

// `bd` (beads) where the fleet lives, in `cwd`: there with that machine's login PATH, here with Homebrew's and
// ~/.local/bin in front (a mod's exec has neither). { code, stdout, stderr }.
export async function bdExec(args, { cwd, timeout } = {}) {
  if (await fleetMachine()) return fleetExec("bd", args, { cwd, timeout });
  return exec("/bin/sh", ["-c", 'PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH" exec "$@"', "sh", "bd", ...args], { cwd, timeout });
}

// A shell line in a terminal where the fleet lives, staying open with a shell when it ends (zsh here, as before;
// there that machine's own login shell): the argv for terminal.open or tab.new.
export async function shellArgv(line) {
  return (await fleetMachine()) ? ["/bin/sh", "-c", `${line}; exec "\${SHELL:-/bin/sh}" -il`] : ["/bin/zsh", "-ic", `${line}; exec zsh -i`];
}

// One snapshot for the folder `cwd` (a repo or any worktree of it), of `epic` or else its current one:
// { ok: true, snap } or { ok: false, kind, message }.
export async function readSnapshot(cwd, epic = null) {
  const bin = await fleetBin();
  let r;
  try {
    r = await fleetExec("fleet", ["status", "--json", "--repo", cwd, ...(epic ? ["--epic", epic] : [])], { cwd, timeout: 20000 });
  } catch (e) {
    return { ok: false, kind: "missing", message: `Can't run ${bin}: ${String(e?.message ?? e)}` };
  }
  if (r.code !== 0) return failure(r.code, r.stderr, bin);
  const out = parseSnapshot(r.stdout, cwd, await githubApprovals(r.stdout, cwd));
  if (out.ok) {
    const phase = await readEpicPhase(out.snap.runDir);
    // The status as the tracker has it now (fleet 0.39), so a triage or close shows without a wave; else the event's.
    out.snap.epicPhase = { ...phase, status: currentStatus(out.snap, phase) };
  }
  return out;
}

// Whether you approved the PRs of beads parked at an approval gate already (the fleet notices only at its next
// wave): pr -> { approved, head, at }, asked of gh where the fleet lives, each PR at most once a minute. null when
// no bead waits at one.
const APPROVALS_EVERY = 60000;
const approvalCache = new Map(); // `${cwd}#${pr}` -> { at, value }
// After the board's own approve: asked again at the next read, not a minute later.
export const forgetApproval = (cwd, pr) => approvalCache.delete(`${cwd}#${pr}`);
async function githubApprovals(stdout, cwd) {
  let gates;
  try { gates = approvalGates(JSON.parse(stdout)); } catch { return null; }
  if (!gates.length) return null;
  const out = new Map();
  await Promise.all(gates.map(async ({ pr }) => {
    const key = `${cwd}#${pr}`, hit = approvalCache.get(key);
    if (hit && Date.now() - hit.at < APPROVALS_EVERY) { out.set(pr, hit.value); return; }
    let value = null;
    try {
      const r = await fleetExec("gh", ["pr", "view", String(pr), "--json", "reviewDecision,headRefOid,reviews"], { cwd, timeout: 15000 });
      if (r.code === 0) {
        const j = JSON.parse(r.stdout);
        const ok = (j.reviews ?? []).filter((v) => v.state === "APPROVED" && (!v.commit?.oid || v.commit.oid === j.headRefOid));
        const at = Date.parse(ok.at(-1)?.submittedAt ?? "");
        // An approving review at the head counts (reviewDecision is empty where no review is required), unless changes are requested.
        value = { approved: ok.length > 0 && j.reviewDecision !== "CHANGES_REQUESTED", head: j.headRefOid ?? null, at: Number.isFinite(at) ? new Date(at).toISOString() : null };
      }
    } catch { /* not known: the gate stays as the fleet has it */ }
    approvalCache.set(key, { at: Date.now(), value });
    if (value) out.set(pr, value);
  }));
  return out;
}

// The run's epic.* events (the epic check, epic.status), which `fleet status --json` leaves out: only those
// lines of events.jsonl, so a long run's file isn't read whole. { check, status }, both null when none.
async function readEpicPhase(runDir) {
  if (!runDir) return { check: null, status: null };
  try {
    const r = await fleetExec("/usr/bin/grep", ["-F", '"type":"epic.', `${runDir}/events.jsonl`], { timeout: 5000 });
    return epicPhase((r.stdout ?? "").split("\n").filter(Boolean));
  } catch { return { check: null, status: null }; }
}

// One bead's fleet events (the lines of events.jsonl that name it, as the bead, the one it came from or one of
// a train's beads), parsed, oldest first. [] when there are none or the file can't be read.
export async function readBeadEvents(runDir, id) {
  if (!runDir || !id) return [];
  try {
    const r = await fleetExec("/usr/bin/grep", ["-F", `"${id}"`, `${runDir}/events.jsonl`], { timeout: 8000 });
    return (r.stdout ?? "").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
  } catch { return []; }
}

// `fleet runs --json` (agent-fleet.flow.runs) when this agent-fleet has it: every run with its repository's
// path, without a fleet status per folder. null when it doesn't (the board then tries the spaces' folders).
export async function readRuns() {
  const w = await fleetWhere();
  let r;
  try { r = await fleetExec("fleet", ["runs", "--json"], { timeout: 15000 }); } catch { return null; }
  return r.code === 0 ? parseRuns(r.stdout, w.on ? (w.home ? `${w.home}/Code` : null) : await codeDir()) : null;
}

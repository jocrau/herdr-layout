// Copied from lib/reach.js by lib/sync.mjs: edit it there, then run `node lib/sync.mjs`.
// What a board shows from another machine when that machine can't be reached, or a read there failed: the last
// state it read, faded, with a tag saying so and how old it is, in the place the board already gives its time.
// Nothing moves: the board keeps its layout, only dimmer, and the tag replaces the time.
import { machines } from "herdr";

// The opacity of a board's (or a row's) content while it shows state it couldn't read again.
export const STALE_OPACITY = 0.55;

// Whether Herdr can't reach machine `on` now (its layout is unavailable on this connection, which includes an
// offline core). This computer (null) is always reachable; so is a machine still connecting or not listed.
export function offline(on, list = machines()) {
  if (!on) return false;
  return (list ?? []).some((m) => m?.name === on && m.layout === "unavailable");
}

// The machines Herdr can't reach now, by name: for a list that asks per row, read once per frame.
export function unreachable(list = machines()) {
  return new Set((list ?? []).filter((m) => m?.name && m.layout === "unavailable").map((m) => m.name));
}

const ago = (ms) => (ms < 60000 ? "just now" : ms < 3600000 ? `${Math.round(ms / 60000)}m ago` : ms < 172800000 ? `${Math.round(ms / 3600000)}h ago` : `${Math.round(ms / 86400000)}d ago`);

// What a board says about state read on machine `on`: null while it's current; else { tag, text, tip }, tag
// "offline" (Herdr can't reach the machine) or "read failed" (it can, but the last read failed). readOk: when the
// last read that worked ended (ms; 0 for never); failed: the newest read failed (with `error`, its message).
export function staleness(on, { readOk = 0, failed = false, error = "", now = Date.now(), list } = {}) {
  const down = offline(on, list === undefined ? machines() : list);
  if (!down && !failed) return null;
  const tag = down ? "offline" : "read failed";
  const when = readOk ? `as of ${ago(now - readOk)}` : "never read";
  const where = on ?? "this computer";
  const tip = down
    ? `${where} can't be reached: this is what was read there ${readOk ? `at ${new Date(readOk).toLocaleTimeString()}` : "before"}. It reads again once the machine is back.`
    : `The last read on ${where} failed${error ? `: ${error}` : ""}. This is what was read ${readOk ? `at ${new Date(readOk).toLocaleTimeString()}` : "before"}.`;
  return { tag, text: `${tag} · ${when}`, tip };
}

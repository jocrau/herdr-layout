// Copied from lib/confirm.js by lib/sync.mjs: edit it there, then run `node lib/sync.mjs`.
// One way to ask before an outward action, in every mod: git-graph's dialog (the popover its branch actions use),
// opened with an action of type "confirm". The mod that asks keeps what to run under the question's id; the
// dialog's yes sets CONFIRM_ANSWER to that id (every mod re-renders on setShared), and the mod runs it then
// (takeAnswer, from render). Cancel or esc just closes the dialog: nothing runs.
import { openOverlay, shared, setShared } from "herdr";

export const CONFIRM_ANSWER = "confirm.answer";
export const CONFIRM_WIDTH = 460;

// A question: { title, text, lines: [{ text, ok }] (checks: ok true / false / null), yes (the verb, as the button
// says it), danger } → the dialog's spec (git.js dialogFor's shape, plus lines).
export function confirmSpec(q) {
  return { title: q.title ?? "Are you sure?", detail: q.text ?? "", lines: (q.lines ?? []).filter((l) => l?.text), confirm: q.yes ?? "OK", danger: Boolean(q.danger) };
}

// Its height: the title, the text and lines wrapped at about 56 characters a line, the buttons.
export function confirmHeight(q) {
  const s = confirmSpec(q), wrap = (text) => String(text).split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 56)), 0);
  return Math.ceil(36 + 26 + wrap(s.detail) * 19 + 8 + s.lines.reduce((n, l) => n + wrap(l.text) * 19, 0) + (s.lines.length ? 10 : 0) + 30 + 52 + 24);
}

// Opens the question; returns its id (keep it with what to run on yes).
export function askConfirm(q) {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  openOverlay({ mod: "git-graph", kind: "dialog", width: CONFIRM_WIDTH, height: confirmHeight(q), props: { role: "dialog", action: { type: "confirm", id, ...q }, ctx: {} } });
  return id;
}

// The dialog's yes.
export function answerConfirm(id) { setShared(CONFIRM_ANSWER, { id, at: Date.now() }); }

// The question `asked` ({ id, ... }) was answered yes?
export function answered(asked) { return Boolean(asked?.id) && shared(CONFIRM_ANSWER)?.id === asked.id; }

// Verbs whose yes is drawn as dangerous (red), as git-graph draws a branch delete.
export const DANGER_VERBS = new Set(["close", "discard"]);

// The question for a pr-flow verb (verbPlan's plan): its label as title and yes, pr-flow's own question as the text.
export function askFor(verb, plan, short) {
  const label = plan?.label ?? verb[0].toUpperCase() + verb.slice(1);
  return { title: `${label} ${short}`, text: plan?.confirm ?? `${label} ${short}?`, yes: label, danger: DANGER_VERBS.has(verb) };
}

// Modified by Jochen Rau, 2026-11, from Herdr's workspace-status mod: see NOTICE.md in this folder.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, agents, theme, run, focused, exec, openOverlay } from "herdr";
import { footerBar } from "./lib/bars.js";
import { offerResume } from "./resume.js";
import { noteFocus } from "./lib/recent.js";
import { parseStatus, slugOf, repoName, syncMarks, repoMenuProps } from "./lib/gitline.js";
import { lastQueue, prForBranch, openPrView, STAGE } from "./lib/prflow.js";

export default class WorkspaceStatus extends View {
  init(_props, cx) {
    // The status bar is always shown: it keeps the recent panes' order for ctrl+tab (lib/recent.js, recent-panes).
    noteFocus();
    cx.timer.every(250, () => noteFocus());
    // The focused terminal's repository, branch and push state: at once when the focus moves to another folder,
    // else every 5 s (a commit, a push, a fetch).
    this.git = null; this.gitKey = null; this.gitAt = 0;
    cx.timer.every(1000, (cx) => this.gitLine(cx));
    // After a restart, the Claude sessions the terminals lost: offered once, when the terminals are back (resume.js).
    cx.timer.after(8000, () => { offerResume(); });
  }

  gitLine(cx) {
    const f = focused(), space = spaces().find(s => s.active);
    const cwd = f?.cwd ?? space?.folder ?? null, on = space?.machine ?? null;
    const key = JSON.stringify([on, cwd]);
    if (this.gitBusy || (key === this.gitKey && Date.now() - this.gitAt < 5000)) return;
    if (!cwd) { if (this.git) { this.git = null; cx.notify(); } this.gitKey = key; return; }
    this.gitBusy = true;
    cx.spawn(async (cx) => {
      const opt = on ? { cwd, on } : { cwd };
      let g = null;
      try {
        // Writes nothing under .git (no index refresh, no fsmonitor cookie).
        const st = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v2", "--branch", "--untracked-files=no"], opt);
        if (st.code === 0) {
          const top = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir", "--show-toplevel"], opt);
          const [common, root] = top.stdout.split("\n");
          const url = await exec("git", ["remote", "get-url", "origin"], opt);
          g = { ...parseStatus(st.stdout), repo: repoName(common), root: root?.trim() || null, on, slug: url.code === 0 ? slugOf(url.stdout) : null };
        }
      } catch { g = this.git; } // couldn't ask (a machine away): keep what it showed
      this.gitBusy = false; this.gitKey = key; this.gitAt = Date.now();
      if (JSON.stringify(g) !== JSON.stringify(this.git)) { this.git = g; cx.notify(); }
    });
  }

  // Right-click on the branch: the git view's repository menu (pull, push, fetch, …) for that repository.
  syncMenu(cx) {
    const g = this.git;
    if (!g?.root) return;
    cx.spawn(async () => {
      const rs = await exec("git", ["remote"], g.on ? { cwd: g.root, on: g.on } : { cwd: g.root }).catch(() => null);
      const m = repoMenuProps(g, (rs?.stdout ?? "").split("\n").map((x) => x.trim()).filter(Boolean), { root: g.root, on: g.on });
      if (m) openOverlay({ mod: "git-graph", kind: "popup", at: "pointer", width: 268, height: m.height, props: { role: "menu", target: m.target, ctx: m.ctx } });
      this.gitAt = 0; // ask git again soon: a pull or push changes the marks
    });
  }

  // The next agent that waits for you, after the one you're in (so clicks go round them all).
  goWaiting(waiting) {
    if (!waiting.length) return;
    const here = waiting.findIndex(a => a.focused);
    run("pane.focus", { pane: waiting[(here + 1) % waiting.length].pane });
  }

  render() {
    const t = theme();
    const space = spaces().find(s => s.active);
    const list = agents();
    const waiting = list.filter(a => a.status === "blocked"), needs = waiting.length;
    const g = this.git, pr = g ? prForBranch(lastQueue(), g.slug, g.branch) : null;
    const label = (icon, text) => h_flex().gap(6).items_center().child(svg(`mods/workspace-chrome/${icon}.svg`).size(13)).child(text);
    return footerBar(h_flex().w_full(), t).px(14).gap(16).bg(t.chrome).text_color(t.muted)
      // Where you are: the machine when it isn't this one; the focused terminal's repository and branch, what's to
      // push (↑) or pull (↓), and the branch's PR when pr-flow tracks it (a click: the PR view); then agents that need
      // you (the sidebar lists them all, but it can be hidden).
      .when(Boolean(space?.machine), el => el.child(label("server", space.machine)))
      .when(Boolean(g?.repo), el => el.child(label("folder", g.repo)))
      // A click (or right-click) on the branch and its marks: pull, push, fetch (the git view's menu).
      .when(Boolean(g), el => el.child(h_flex().id("git-branch").gap(6).px(6).py(1).rounded(5).items_center().cursor_pointer()
        .hover(s => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => this.syncMenu(cx))
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.syncMenu(cx); })
        .child(div().id("git-branch-name").tooltip("Click: open in git view, pull, push, fetch").child(label("branch", g.branch ?? "detached")))
        .children(syncMarks(g).map((m, i) => div().id(`git-mark-${i}`).text_color(m.tone === "push" ? t.ansi2 : m.tone === "pull" ? t.ansi3 : t.dim).tooltip(`${m.tip}\nClick: open in git view, pull, push, fetch`).child(m.text)))))
      .when(Boolean(pr), el => el.child(h_flex().id("branch-pr").gap(6).px(6).py(1).rounded(5).items_center().cursor_pointer()
        .hover(s => s.bg(t.hover).text_color(t.foreground))
        .tooltip(`${pr.short} · ${pr.title}${pr.next_step?.text ? `\n${pr.next_step.text}` : ""}\nClick: the PR view`)
        .on_click(() => openPrView(pr.key))
        .child(div().text_color(t.accent).child(`#${pr.key.split("#")[1]}`))
        .when(Boolean(STAGE[pr.stage]), x => x.child(div().text_color(STAGE[pr.stage][1] ? t.foreground : t.dim).child(STAGE[pr.stage][0])))))
      // A link to them: each click goes to the next agent that waits for you (its space and tab with it).
      .when(needs > 0, el => el.child(h_flex().id("needs-you").gap(6).px(6).py(1).rounded(5).items_center().text_color(t.blocked)
        .cursor_pointer().hover(s => s.bg(t.blocked + "26")).tooltip(waiting.map(a => `${a.tab_name || a.title} · ${a.space_name}`).join("\n"))
        .on_click(() => this.goWaiting(waiting))
        .child(div().size(6).rounded(3).bg(t.blocked)).child(`${needs} need${needs === 1 ? "s" : ""} you`)));
  }
}

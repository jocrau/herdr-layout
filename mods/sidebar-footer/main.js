// Modified by Jochen Rau, 2026-11: only the footer of Herdr's workspace-chrome, without Add machine
// (Settings > Machines adds them); the settings gear without its word, and beside it the Claude usage the status bar
// used to show (lib/usage.js).
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, run, updates, layout } from "herdr";
import { footerBar, FOOTER_H } from "./lib/bars.js";
import { usage, usageView, readUsage } from "./lib/usage.js";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// One footer row like the status bar beside it (lib/bars.js): the settings gear as a button a little shorter than
// the row, a dot on it when an update is ready; then the usage, left out on the rail.
export default class SidebarFooter extends View {
  init(_props, cx) {
    this.usage = null;
    cx.timer.every(15000, (cx) => this.load(cx));
    this.load(cx);
  }

  load(cx) {
    cx.spawn(async (cx) => {
      const data = await readUsage();
      if (JSON.stringify(data) !== JSON.stringify(this.usage)) { this.usage = data; cx.notify(); }
    });
  }

  render() {
    const t = theme();
    const collapsed = narrow();
    const u = this.usage ? usage(this.usage) : null;
    return footerBar(h_flex().w_full(), t).bg(t.chrome).px(8).gap(10).text_color(t.muted).overflow_hidden()
      .when(collapsed, el => el.px(0).justify_center())
      .child(h_flex().id("settings").relative().flex_none().h(FOOTER_H - 6).w(FOOTER_H - 4).justify_center().items_center().rounded(6)
        .tooltip("Settings")
        .hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
        .on_click(() => run("app.settings"))
        .child(svg("mods/sidebar-footer/settings.svg").size(13))
        .when(Boolean(updates().app.ready), el => el.child(div().size(6).rounded_full().bg(t.accent).absolute().top(3).right(3))))
      .when(!collapsed && u?.rows.length > 0, el => el.child(usageView(u, t)));
  }
}

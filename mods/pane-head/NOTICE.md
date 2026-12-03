# pane-head: origin and changes

**From:** Herdr's built-in `sheet-pane` mod, version 0.1.19 (the pane header of Herdr's `main` layout).

**Licence:** Apache-2.0, in LICENSE-HERDR in this folder.

**Changed by Jochen Rau, 2026-12:**

- Renamed to `pane-head`.
- No folder or branch: the status bar (`usage-status`) shows where the focused pane is, with its push state and
  PR. The header keeps the program, the agent's state and, on hover, split, zoom and close at its right end.
- Text sizes from `lib/type.js`.
- Redraws on hover only when the hover state changes.

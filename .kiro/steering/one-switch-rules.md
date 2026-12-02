---
inclusion: always
---

# One-switch rules

Hard rules every UI change must follow. Taken from the scan engine contract
(DESIGN.md §4.1) and the six invariants (DESIGN.md §4.2). No UI is accepted if it
breaks any of these.

## Scan engine contract
- Structure is `ScanRoot` → `ScanGroup` → `ScanItem`. Every interactive control is
  a `ScanItem` inside a `ScanGroup`.
- Group scanning: the highlight moves group by group; one press enters a group;
  then item by item; one press selects.
- Every group has a visible **Back** item. Every screen and dialog has a route
  **home**. (The "Last Exit" invariant.)
- Settings are also scannable: scan speed (0.6 s – 3 s) and pause scanning.
- Input is Space by default; any key or a USB switch that sends a key is allowed.
  Ignore key repeat. Space never scrolls the page.
- Visual state is always clear: thick high-contrast highlight, large targets,
  no hover-only actions.

## Invariants (these become property-based tests)
1. **Reachable.** Every enabled `ScanItem` is reachable from the root in
   ≤ N presses. N is set per app (e.g. 12).
2. **No dead ends.** Every state has at least one route back to home. No traps.
3. **Hidden/disabled safe.** Hidden or disabled items are never highlighted or
   selected.
4. **One press, one select.** One press selects at most one item.
5. **Speed ≠ order.** Changing the scan speed never changes the scan order.
6. **Dialog focus.** A dialog that opens takes the scan focus; closing it returns
   focus to where it was.

## Checks before a UI change is accepted
- Every new control is a `ScanItem` inside a `ScanGroup`.
- Its group has a visible Back item.
- Its screen has a route home.
- It opens no hover-only path and never scrolls on Space.
- It keeps every invariant above true.

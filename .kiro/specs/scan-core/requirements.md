# Requirements Document

## Introduction

**scan-core** is the one-switch scanning engine for NeverTrapped: a framework-light TypeScript package at `packages/scan-core/` that lets people who can press only one key operate a web app. A Highlight moves over the screen on a timer; the user presses once when it reaches what they want.

The engine builds a scan tree (`ScanRoot` → `ScanGroup` → `ScanItem`), moves a visible Highlight group by group then item by item, and acts on a single accepted Press of the switch key (Space by default, plus at most one configurable key). It guarantees the "Last Exit" invariant — an engine-owned Back item in every group and a route home from every screen and dialog — so a one-switch user is never trapped.

This document defines the engine's core behavior and seven invariants that must hold over any generated scan tree. Each invariant is verified with property-based tests using fast-check over generated scan trees; the corresponding tasks will be created in the tasks phase.

## Glossary

- **Scan_Engine**: The framework-light TypeScript package at `packages/scan-core/` that drives one-switch scanning.
- **ScanRoot**: The root of the scan tree; the entry point of scanning.
- **ScanGroup**: A group of ScanItems; the Highlight moves group by group and a Press enters a group.
- **ScanItem**: A single interactive control inside a ScanGroup; a Press activates it.
- **Back item**: An engine-owned synthetic ScanItem, always the last item of every ScanGroup, that returns to group-level scanning; it can never be hidden, disabled, or removed by app code.
- **Home item**: A ScanItem in the first group of every non-home screen that returns the Scan focus to the home screen; the Scan_Engine requires it and throws if absent.
- **Last Exit invariant**: The rule that every group has a Back item and every non-home screen has a Home item, so a one-switch user is never trapped.
- **Switch key**: Space by default, plus at most one extra configurable key.
- **Highlight**: The visible indicator on the current Scan focus.
- **Scan focus**: The group or item holding the Highlight.
- **Accepted Press**: A non-repeat keydown of the switch key arriving at least `debounceMs` after the previous accepted Press; auto-repeat and holds are ignored until keyup.
- **debounceMs**: Minimum interval between accepted Presses; default 250 ms, configurable 0–1000 ms.
- **postSelectDelayMs**: Delay after an activation before resuming scanning; default equals one scan interval.
- **Scan speed**: Highlight dwell time per target; configurable 0.6–3 s.
- **Pause**: A scan state where the Highlight is stopped on the current Scan focus, entered only by activating a Pause item, which is engine-owned and synthetic and sits just before Back in every group (Requirement 5.1).
- **Eligible**: A target that is visible, enabled, and present in the current scan tree.
- **Stable id**: An identifier assigned by the Scan_Engine that persists across scan-tree rebuilds.
- **maxReachCost**: The maximum, over all enabled ScanItems, of `reachCost`, where `reachCost(item)` is the number of Highlight advances plus accepted Presses from the start state to activating the item; the Scan_Engine exposes this value.
- **Budget**: A per-app maximum reachCost; a test fails when `maxReachCost` exceeds it.
- **Injectable Scheduler**: A single injectable object exposing `now()`, `setTimeout()`, and `clearTimeout()` (default: `performance.now` plus the host `setTimeout`/`clearTimeout`), used for both event-log timestamps and scheduling Highlight advances.
- **Dialog**: A modal layer (one level only) that takes the Scan focus when opened.
- **Event log**: Ordered record of Highlight changes and actions; each entry has `seq`, `t`, `type`, and the target id.
- **Event types**: `highlight`, `enter`, `activate`, `back`, `pause`, `resume`.

## Requirements

### Requirement 1: Scan Tree Structure

**User Story:** As a developer integrating one-switch access, I want the Scan_Engine to build a scan tree from the page's interactive controls, so that every control becomes navigable with one key.

#### Acceptance Criteria

1. THE Scan_Engine SHALL build a scan tree from the page's interactive controls with exactly one ScanRoot, where each ScanGroup contains ScanItems and no ScanGroup is nested inside another ScanGroup.
2. THE Scan_Engine SHALL place every interactive control as exactly one ScanItem inside a ScanGroup, with no control omitted or duplicated.
3. THE Scan_Engine SHALL append a Back item as the last item of every ScanGroup and SHALL keep the Back item visible, enabled, and present regardless of app code.
4. IF a screen other than the home screen has no Home item in its first group, THEN THE Scan_Engine SHALL throw a descriptive error identifying the screen.
5. IF an interactive control cannot be placed inside a ScanGroup, THEN THE Scan_Engine SHALL reject the control with an error identifying it, keeping all already-placed controls.

### Requirement 2: Scanning Behavior

**User Story:** As a one-switch user, I want the Highlight to move automatically over groups and items, so that I can press once when it reaches what I want.

#### Acceptance Criteria

1. WHILE scanning, THE Scan_Engine SHALL advance the Highlight from one ScanGroup to the next in scan-tree order once per scan-speed interval, wrapping last to first.
2. WHEN a ScanGroup is entered, THE Scan_Engine SHALL advance the Highlight from one ScanItem to the next within that ScanGroup in scan-tree order once per scan-speed interval, wrapping last to first.
3. WHILE scanning at group level, THE Scan_Engine SHALL skip any ScanGroup, other than the first group of the screen, whose only eligible items are the engine-owned Pause and Back items.

### Requirement 3: Input and Press

**User Story:** As a one-switch user, I want to act with a single key press, so that I do not need fine motor control.

#### Acceptance Criteria

1. WHILE the Highlight is on a ScanGroup, WHEN an accepted Press occurs, THE Scan_Engine SHALL enter that ScanGroup and move the Highlight to its first eligible ScanItem.
2. WHILE the Highlight is on a ScanItem, WHEN an accepted Press occurs, THE Scan_Engine SHALL activate that ScanItem.
3. WHILE the Highlight is on the Back item, WHEN an accepted Press occurs, THE Scan_Engine SHALL return to group-level scanning.
4. THE Scan_Engine SHALL only enter ScanGroups and only activate ScanItems.
5. WHEN an activation occurs, THE Scan_Engine SHALL call exactly one `element.click()` on the activated ScanItem if it is real, and SHALL produce its event without calling `element.click()` if the activated ScanItem is engine-owned synthetic (Back or Pause).
6. WHEN the switch key is pressed, THE Scan_Engine SHALL prevent the default browser action so that a native button never fires twice.
7. THE Scan_Engine SHALL accept a Press only as a non-repeat keydown of the switch key arriving at least `debounceMs` after the previous accepted Press, ignoring auto-repeat and holds until keyup.
8. WHERE `debounceMs` is configured, THE Scan_Engine SHALL use a value in the inclusive range 0–1000 ms, defaulting to 250 ms.
9. THE Scan_Engine SHALL use Space as the default switch key and SHALL allow at most one additional configurable key.

### Requirement 4: After Activation

**User Story:** As a one-switch user, I want the Highlight to return to a safe position after I activate something, so that I always know where I am.

#### Acceptance Criteria

1. WHEN an activation occurs, THE Scan_Engine SHALL wait `postSelectDelayMs` before resuming scanning.
2. WHERE the same screen remains after the delay, THE Scan_Engine SHALL return to group-level scanning starting at the ScanGroup that contained the activated ScanItem.
3. WHERE a Dialog opened or the screen changed, THE Scan_Engine SHALL follow the Dialog Focus rules in Requirement 9.

### Requirement 5: Pause and Resume

**User Story:** As a one-switch user, I want to pause and resume scanning, so that I can rest without losing my place.

#### Acceptance Criteria

1. THE Scan_Engine SHALL place an engine-owned synthetic Pause item just before the Back item in every group of every screen and SHALL keep each Pause item visible, enabled, and present regardless of app code. The one exception: a group other than the first whose Back item would then cost more than the Budget has no Pause item; the first group always has one.
2. WHEN the Pause item is activated, THE Scan_Engine SHALL emit only a `pause` event without calling `element.click()`.
3. WHILE scanning is paused, THE Scan_Engine SHALL stop moving the Highlight and keep it on the current Scan focus.
4. WHILE scanning is paused, WHEN an accepted Press occurs, THE Scan_Engine SHALL resume scanning and emit a `resume` event without activating anything. IF the Highlight was on the Pause or Back item, THEN THE Scan_Engine SHALL move it to the first eligible real ScanItem of that group (a `highlight` event after `resume`); otherwise it SHALL keep the Highlight where it is.
5. THE Scan_Engine SHALL enter Pause only by activating the Pause item.
6. WHEN the page loads, THE Scan_Engine SHALL start paused with the Highlight on the first eligible ScanGroup, and SHALL start scanning on the first accepted Press without activating anything.
7. WHILE in the PostActivate wait after an activation, WHEN an accepted Press occurs, THE Scan_Engine SHALL keep the Highlight on the current Scan focus and keep the Event log unchanged until the wait completes.

### Requirement 6: Scan Speed

**User Story:** As a one-switch user, I want to set the scan speed, so that the Highlight matches how fast I can press.

#### Acceptance Criteria

1. WHERE a scan speed is configured in the inclusive range 0.6–3 s, WHILE scanning, THE Scan_Engine SHALL keep the Highlight on each Scan focus for that interval before advancing.
2. IF a non-numeric or missing scan speed is provided, THEN THE Scan_Engine SHALL default to 1.0 s with a console warning.
3. IF a scan speed outside 0.6–3 s is provided, THEN THE Scan_Engine SHALL clamp the value to the nearest bound (0.6 or 3 s).
4. WHEN the scan speed is changed, THE Scan_Engine SHALL apply the new interval from the next Highlight advance without changing the remaining time on the current Scan focus.

### Requirement 7: Hidden and Disabled Safety

**User Story:** As a one-switch user who cannot see the whole screen, I want hidden and disabled controls skipped, so that the Highlight never stops on something I cannot use.

#### Acceptance Criteria

1. WHILE scanning, IF a ScanItem is hidden or disabled, THEN THE Scan_Engine SHALL skip it by moving the Highlight to the next eligible ScanItem without dwelling on it.
2. THE Scan_Engine SHALL highlight and activate only eligible ScanItems.
3. IF the Scan focus becomes hidden or disabled, THEN THE Scan_Engine SHALL move the Highlight to the next eligible target.

### Requirement 8: Live Page Changes

**User Story:** As a one-switch user, I want the Highlight to stay valid when the page changes, so that I am never stuck on a removed control.

#### Acceptance Criteria

1. WHEN controls are added, removed, re-ordered, hidden, disabled, or re-enabled, THE Scan_Engine SHALL rebuild the scan tree.
2. WHEN the scan tree is rebuilt, THE Scan_Engine SHALL keep the Highlight on the same ScanItem by stable id if it is still eligible, otherwise move to the next eligible ScanItem in scan order.
3. THE Scan_Engine SHALL discard references to removed elements.

### Requirement 9: Dialog Focus

**User Story:** As a one-switch user, I want an opening Dialog to take the Scan focus and a closing Dialog to return focus, so that I can act on the Dialog and return to where I was.

#### Acceptance Criteria

1. WHEN a Dialog opens, THE Scan_Engine SHALL move the Highlight to the Dialog's first eligible ScanGroup.
2. WHEN the Dialog closes or is removed by the app, THE Scan_Engine SHALL restore the Highlight to the target that held it before the Dialog opened, if that target is still eligible.
3. IF the previous target is not eligible when the Dialog closes, THEN THE Scan_Engine SHALL move the Highlight to the first eligible ScanGroup of the screen.
4. THE Scan_Engine SHALL support only one level of Dialog at a time.

### Requirement 10: Visual and Accessibility

**User Story:** As a one-switch user with limited vision or attention, I want the highlighted item to be obvious, so that I know exactly where the Highlight is.

#### Acceptance Criteria

1. THE Scan_Engine SHALL render the Highlight with an outline at least 4 px wide and a contrast ratio of at least 3:1 against the item's own background; for the engine's own Back and Pause markers, against the background of the group they sit in. The outline SHALL follow the rounded corners of the highlighted element.
6. WHILE a ScanGroup is entered, THE Scan_Engine SHALL show its Pause and Back items as visible markers in one row of their own at the end of the group, so the app's items keep their size. A marker SHALL be at least as tall as the group's first item (at least 48 px) and use its text size. A marker that is not highlighted SHALL take the group's own text colour on a see-through background, with a dashed border of at least 3:1 contrast against the background; the highlighted marker SHALL be clearly different (solid fill).
2. THE Scan_Engine SHALL document a minimum ScanItem size of 44×44 px as an app-integration requirement and SHALL leave ScanGroup size to the integrating app.
3. WHERE `prefers-reduced-motion` is set, THE Scan_Engine SHALL move the Highlight without animation.
4. THE Scan_Engine SHALL move real DOM focus to the highlighted item.
5. THE Scan_Engine SHALL announce group entry and activation through a polite live region and SHALL limit announcements to those events.

### Requirement 11: Event Log

**User Story:** As a developer or test author, I want an event log of every Highlight change and action, so that tests can replay a run deterministically.

#### Acceptance Criteria

1. THE Scan_Engine SHALL accept a single injectable Scheduler exposing `now()`, `setTimeout()`, and `clearTimeout()` (default: `performance.now` plus the host `setTimeout`/`clearTimeout`), and SHALL use the Scheduler for both event-log timestamps and scheduling Highlight advances.
2. WHEN the Highlight moves to a different target, a group is entered, an item is activated, the Back item is used, scanning is paused, or scanning is resumed, THE Scan_Engine SHALL record the corresponding `highlight`, `enter`, `activate`, `back`, `pause`, or `resume` event.
3. THE Scan_Engine SHALL include in each entry `seq` (monotonic integer from 0), `t` (time from the Scheduler), `type` (one of: highlight, enter, activate, back, pause, resume), and the target id.
4. WHEN the Event log is read, THE Scan_Engine SHALL return events in `seq` order, empty when none recorded.

### Requirement 12: Framework-Light Implementation

**User Story:** As a maintainer, I want the Scan_Engine to be a framework-light TypeScript package, so that it can be embedded in any web app without a heavy dependency.

#### Acceptance Criteria

1. THE Scan_Engine SHALL be implemented as a TypeScript package at `packages/scan-core/` whose declared runtime dependencies do not include any UI rendering framework.

### Requirement 13: Invariant — Reachable

**User Story:** As a test author, I want every enabled ScanItem reachable within a bounded cost, so that a one-switch user is never stuck too far from any control.

#### Acceptance Criteria

1. THE Scan_Engine SHALL expose `maxReachCost` for a scan tree, where the engine is modeled as a state machine and `reachCost(item)` is the number of Highlight advances plus accepted Presses from the start state to activating the item.
2. THE Scan_Engine SHALL satisfy the Reachable property: for every generated scan tree, `maxReachCost` does not exceed the per-app budget, verified by a property-based test using fast-check over generated scan trees (task created in the tasks phase).

### Requirement 14: Invariant — No Dead Ends

**User Story:** As a test author, I want every state to have a route home, so that no one-switch user is ever trapped.

#### Acceptance Criteria

1. THE Scan_Engine SHALL satisfy the No Dead Ends property: for every generated scan tree and every reachable state, a finite sequence of accepted Presses and advances reaches group-level scanning of the home screen, verified by a property-based test using fast-check over generated scan trees (task created in the tasks phase).

### Requirement 15: Invariant — Hidden or Disabled Safe

**User Story:** As a test author, I want hidden and disabled items never highlighted or activated, so that the Highlight always rests on usable controls.

#### Acceptance Criteria

1. THE Scan_Engine SHALL satisfy the Hidden or Disabled Safe property: for every generated scan tree containing hidden or disabled items, across any generated sequence of page changes, advances, and accepted Presses, no hidden or disabled ScanItem is highlighted or activated, verified by a property-based test using fast-check over generated scan trees (task created in the tasks phase).

### Requirement 16: Invariant — One Press, One Action

**User Story:** As a test author, I want one Press to produce at most one action, so that a single key press never triggers multiple actions.

#### Acceptance Criteria

1. THE Scan_Engine SHALL satisfy the One Press, One Action property: for every generated scan tree and accepted-Press sequence, each accepted Press produces at most one event from the set {`enter`, `activate`, `back`, `pause`, `resume`}, where a synthetic Back or Pause produces its event without an `element.click()` call and a real-item activation produces at most one `element.click()` call, verified by a property-based test using fast-check over generated scan trees (task created in the tasks phase).

### Requirement 17: Invariant — Speed Does Not Change Order

**User Story:** As a test author, I want the scan order independent of scan speed, so that changing speed only changes timing, not navigation.

#### Acceptance Criteria

1. THE Scan_Engine SHALL satisfy the Speed Does Not Change Order property: for every generated scan tree and the same state-relative actions, the sequence of highlighted targets recorded in the Event log is identical at any two scan speeds in 0.6–3 s, differing only in timestamps, verified by a property-based test using fast-check over generated scan trees (task created in the tasks phase).

### Requirement 18: Invariant — Dialog Focus

**User Story:** As a test author, I want a Dialog to take focus when it opens and return focus when it closes, so that the user always knows where the Highlight is.

#### Acceptance Criteria

1. THE Scan_Engine SHALL satisfy the Dialog Focus property stated in Requirement 9: for every generated scan tree with Dialogs, opening a Dialog moves the Highlight to the Dialog and closing that Dialog restores the Highlight that immediately preceded that Dialog's opening, or the first eligible group if the prior target is no longer eligible, verified by a property-based test using fast-check over generated scan trees (task created in the tasks phase).

### Requirement 19: Invariant — Valid Focus

**User Story:** As a test author, I want the highlighted target to always exist and be eligible, so that the Highlight never points at a missing or unusable control.

#### Acceptance Criteria

1. THE Scan_Engine SHALL satisfy the Valid Focus property: for every generated scan tree, across any sequence of page changes, advances, and accepted Presses, the highlighted target always exists in the current scan tree and is eligible, verified by a property-based test using fast-check over generated scan trees (task created in the tasks phase).

## Correctness Properties (Property-Based Tests)

The seven invariants below are correctness properties that must hold over any generated scan tree. Each is verified with property-based tests using fast-check over generated scan trees. The corresponding property-based test tasks will be created in the tasks phase.

| # | Invariant | Property |
|---|-----------|----------|
| 1 | Reachable | `maxReachCost` does not exceed the per-app budget for any generated tree |
| 2 | No dead ends | From every reachable state, a finite sequence of presses and advances reaches group-level scanning of the home screen |
| 3 | Hidden or disabled safe | No hidden or disabled item is ever highlighted or activated, across any page changes, advances, and presses |
| 4 | One press, one action | Each accepted Press produces at most one event from {enter, activate, back, pause, resume}; synthetic Back/Pause produce no `click()`, real activation at most one `click()` |
| 5 | Speed does not change order | The sequence of highlighted targets is identical at any two speeds in 0.6–3 s for the same state-relative actions |
| 6 | Dialog focus | Opening a Dialog moves the Highlight to it; closing it restores the prior target or the first eligible group (Requirement 9) |
| 7 | Valid focus | The highlighted target always exists in the current tree and is eligible |

Note: Property-based test tasks will be created in the tasks phase. Each invariant will have a fast-check generator for scan trees and an assertion over the generated trees. These invariants back Requirements 13 through 19 above.

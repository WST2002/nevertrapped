# Design Document — scan-core

## Overview

**scan-core** is the one-switch scanning engine for NeverTrapped: a framework-light TypeScript package at `packages/scan-core/` that lets a person who can press only one key operate any web app. The engine builds a **scan tree** (`ScanRoot` → `ScanGroup` → `ScanItem`), moves a visible **Highlight** group-by-group then item-by-item on a timer, and acts on a single accepted **Press** of the switch key (Space by default, plus at most one extra configurable key).

The defining guarantee is the **Last Exit invariant**: an engine-owned **Back item** is the last item of every group (never hideable, disableable, or removable by app code), every non-home screen must carry a **Home item** in its first group (the engine throws if absent), and an engine-owned synthetic **Pause item** sits just before Back in every group (a later group drops it only when its Back would then exceed the budget). Together these guarantee a one-switch user is never trapped.

The engine is an explicit **finite state machine** driven by two input streams — **advances** (from the injectable Scheduler) and **accepted Presses** (from the press handler). That model makes the seven invariants machine-verifiable with [fast-check](https://fast-check.dev/docs/core-blocks/properties/) property-based tests over generated scan trees. A single injectable **Scheduler** (`now()`, `setTimeout()`, `clearTimeout()`) provides both event-log timestamps and Highlight-advance scheduling, so tests drive the engine deterministically without real time.

This design realizes the 19 requirements in `requirements.md`, drawing on the scan-engine contract in [`docs/DESIGN.md`](../../../docs/DESIGN.md) §4.1–4.2 and the hard rules in [`.kiro/steering/one-switch-rules.md`](../../steering/one-switch-rules.md). The scanning model (auto-scan through groups then items; one press to enter; one press to select) is the standard pattern used by Apple Switch Control and Android Switch Access.

### Design decisions

- **Back and Pause are engine-owned synthetic items.** Pressing **Back** emits `back` and returns to group-level scanning (screen tree) or closes the dialog and restores the saved snapshot (dialog tree); it is synthetic so no `element.click()` fires. **Pause** is synthetic (like Back), placed just before Back in every group (except a later group whose Back would then exceed the budget), always visible/enabled/present; activating it emits only `pause` (no `activate`, no `click`) and enters the Paused state. The One-Press-One-Action invariant constrains the set `{enter, activate, back, pause, resume}` — each accepted press yields at most one event from that set and at most one `click()` (only for real action/home items).
- **The engine starts Paused.** On load the Highlight rests on the first eligible group and the timer is off; the first accepted press emits only `resume` and starts scanning without activating anything. Thereafter Paused is entered only by activating a Pause item (5.5). Resuming from Pause (or Back) moves the Highlight to the group's first eligible real item (`resume`, then `highlight`), so the user never restarts on a step (5.4). Presses during PostActivate are ignored (no event, no action — 5.7).
- **reachCost counts the start press.** `reachCost(item) = i + p + 3` (the `resume` start press + `enter` + `activate` presses, plus `i` group advances and `p` item advances). `maxReachCost` indexes only eligible, non-skipped groups; groups with no eligible real item (only Pause and Back left) are excluded, except the first group, which is always scanned.
- **setTree is transactional.** The whole candidate tree is built and validated before install; on any failure the previous tree is kept (no half-swap). `maxReachCost ≤ budget` is one of the checks, so a trapping tree fails fast at integration/test time.
- **One eligibility function everywhere.** A single `isEligible()` drives the scanner, focus, activation, and rebuild; it is re-checked immediately before moving focus and before calling `click()`.

### Scope and non-goals

**In scope:** scan tree model, scanning FSM, input/press handling, scheduling/scan-speed, pause/resume, after-activation behavior, live page changes, dialog focus, event log, accessibility hooks, public API, property-based test design.

**Non-goals (integrating app's job):** app UI layout/styling (beyond the engine's Highlight), `ScanGroup` sizing, control content/actions, and the journey runner that consumes scan-core (separate spec).

## Architecture

### Package layout

A single TypeScript package with no UI-framework runtime dependency (Requirement 12.1). All DOM contact is vanilla (`HTMLElement`, `addEventListener`, `MutationObserver`, `focus`, `click`, `getComputedStyle`).

```
packages/scan-core/
  src/
    engine.ts      state machine, scanning, dialog snapshot, event log
    tree.ts         builder, validation, eligibility, reachCost
    input.ts        press handler (keydown/keyup, debounce, preventDefault)
    scheduler.ts    injectable Scheduler {now, setTimeout, clearTimeout}
    a11y.ts         focus manager, highlight overlay, live region
    index.ts        public API surface
  test/
    property/      fast-check properties 1–8
    unit/          table-driven unit tests (clamping, debounce, timing, errors, structure)
    integration/   Playwright integration tests (DOM focus, click, a11y, preventDefault)
  package.json     runtime "dependencies": {} (or none)
  tsconfig.json
```

### High-level data flow

```mermaid
flowchart LR
    App[Integrating App] -- ScanTreeSpec --> API[index.ts API]
    API --> Tree[tree.ts: build/validate/eligibility/reachCost]
    Tree -- ScanTree --> Engine[engine.ts: FSM]
    Watcher[MutationObserver] -- batched rebuild --> Tree
    Input[input.ts: press handler] -- accepted Press --> Engine
    Sched[scheduler.ts] -- advance / now --> Engine
    Engine --> A11y[a11y.ts: focus/highlight/live-region]
    Engine -- events --> API
    Tree -- maxReachCost --> API
```

1. The app hands the engine a `ScanTreeSpec`. `tree.ts` validates it, appends a Back item to every group, requires a Home item in the first group of every non-home screen, injects a Pause item just before Back in every group (dropped from a later group only when its Back would then exceed the budget), assigns **stable ids**, and produces the internal `ScanTree`.
2. `engine.ts` owns all behavior as an FSM, driven by advances (Scheduler) and accepted Presses (`input.ts`).
3. On each transition it updates the Highlight, writes to the event log, moves DOM focus, and announces enter/activate through the live region (`a11y.ts`).
4. A `MutationObserver` on the app root rebuilds the tree on live page changes; the engine reconciles the Highlight by stable id.
5. `tree.ts` derives `maxReachCost` for budget checks.

### Why a state machine

Modeling the engine as an explicit FSM lets the same model drive the live engine, the `reachCost` computation, and the property tests — behavior, cost, and tests share one definition of state and transition, so they cannot drift apart.

## Components and Interfaces

### Public API (`index.ts`)

```ts
export type SwitchKey = ' ' | string; // ' ' is Space

export interface Scheduler {
  now(): number;                                    // default performance.now
  setTimeout(cb: () => void, ms: number): number;   // default host setTimeout
  clearTimeout(id: number): void;                   // default host clearTimeout
}

export interface ScanEngineOptions {
  switchKey?: SwitchKey;            // default ' '
  extraSwitchKey?: SwitchKey | null; // at most one extra; default null
  scanSpeedMs?: number;             // default 1000; clamped [600, 3000]
  debounceMs?: number;              // default 250; clamped [0, 1000]
  postSelectDelayMs?: number;       // default = scanSpeedMs
  scheduler?: Scheduler;            // single injectable Scheduler {now, setTimeout, clearTimeout}
  budget?: number;                  // per-app maxReachCost; default Infinity
  root?: HTMLElement | Document;    // MutationObserver scope; default document
}

export interface ScanItemSpec {
  id: string;                       // app-provided local id (input to stable id)
  element: HTMLElement;              // the control (null for engine-injected Back/Pause)
  kind?: 'action' | 'home' | 'pause'; // default 'action'
}

export interface ScanGroupSpec { id: string; element: HTMLElement | null; items: ScanItemSpec[]; }
export interface ScanTreeSpec { screenId: string; isHome?: boolean; groups: ScanGroupSpec[]; }

export interface ScanEvent {
  seq: number;   // monotonic integer from 0
  t: number;     // Scheduler.now() time
  type: 'highlight' | 'enter' | 'activate' | 'back' | 'pause' | 'resume' | 'integration-error';
  targetId: string;
}

export class ScanEngine {
  constructor(opts?: ScanEngineOptions);
  setTree(spec: ScanTreeSpec): void;     // transactional build/validate/install; throws on Home-missing/budget
  start(): void;                          // attach listeners; start Paused on first eligible group
  destroy(): void;                        // detach listeners, disconnect observer, clear timer, drop refs
  setScanSpeed(ms: number): void;         // clamped; applies from next advance, keeps current dwell
  pause(): void; resume(): void;
  openDialog(spec: ScanTreeSpec): void;   // one level; throws if a dialog is open
  closeDialog(): void;
  onEvent(cb: (e: ScanEvent) => void): () => void;
  getEvents(): ScanEvent[];               // in seq order
  getMaxReachCost(): number;
}
```

### Component notes

- **tree.ts** — Builder, validation, eligibility, reachCost. Builds a `ScanTree` from a `ScanTreeSpec` (flat groups, no nesting — 1.1; each control in exactly one group — 1.2), appends the engine-owned Back to every group (1.3), injects the engine-owned Pause just before Back in every group, dropping it from a later group only when that group's Back would exceed the budget (5.1), requires Home in the first group of non-home screens (throws `HomeMissingError` — 1.4), rejects unplaceable controls (1.5), assigns stable ids. `setTree` is **transactional**: build + validate the whole candidate before install; on error keep the previous tree. Validation checks ≥1 group, unique group ids, unique item ids per group, stable id = `groupId/itemId`, Home present **and eligible** on non-home screens, and `maxReachCost ≤ budget`. If Home becomes ineligible during a live change, log an `integration-error` event and `console.error` — never silently continue.
- **engine.ts** — The FSM (states, transitions, scanning, dialog snapshot, event log). Driven by Scheduler advances and accepted Presses. On each transition updates the Highlight, writes the event log, moves DOM focus, and announces.
- **input.ts** — Listens for `keydown`/`keyup` on the switch key(s). **Accepted Press** = a non-repeat keydown of the switch key arriving ≥ `debounceMs` after the previous accepted press; auto-repeat and held keys are ignored until `keyup` resets state (3.7). Always `preventDefault` on the switch keys **except** when focus is in a text input, `textarea`, or `contenteditable` (3.6). Reset held-key state on window blur. Activation order: re-check eligibility → enter PostActivate → `element.click()` once (real items only). DOM focus moves through a single focus manager using `focus({preventScroll: true})`.
- **scheduler.ts** — One injectable `Scheduler {now, setTimeout, clearTimeout}`. At most one pending callback at a time, guarded by a **generation counter** so stale callbacks (after pause, destroy, tree replacement, or dialog change) do nothing. Never `setInterval`. A scan-speed change keeps the remaining dwell of the current target and applies the new interval from the next advance (6.4).
- **a11y.ts** — Focus manager (single `focus({preventScroll:true})`), Highlight overlay (outline ≥4 px, ≥3:1 contrast — 10.1), and a polite live region announcing only `enter`/`activate` (10.5). The Highlight overlay element lives **outside** the app root so it never triggers MutationObserver rebuilds. Reduced motion: no animation when `prefers-reduced-motion` (10.3).
- **MutationObserver** — Observes only the app root. Batches all mutations into **one** rebuild scheduled through the Scheduler. Reconciles focus by stable id. In `destroy()`, disconnects the observer and sets a destroyed flag (8.3).

## Data Models

### Core types

```ts
export type ItemKind = 'action' | 'home' | 'pause' | 'back';

export interface ScanItem {
  readonly id: string;                // stable id (groupId/localId), persists across rebuilds
  readonly kind: ItemKind;
  readonly element: HTMLElement | null; // null for synthetic Back/Pause
  readonly group: ScanGroup;
}

export interface ScanGroup {
  readonly id: string;
  readonly element: HTMLElement | null;
  readonly items: ReadonlyArray<ScanItem>; // Back is always last
  readonly backItem: ScanItem;             // the engine-owned Back
}

export interface ScanRoot {
  readonly screenId: string;
  readonly isHome: boolean;
  readonly groups: ReadonlyArray<ScanGroup>;
  readonly firstGroup: ScanGroup;    // must contain Home if !isHome; always contains Pause; never skipped
}
```

### Eligibility (one function)

A single `isEligible(item)` is shared by the scanner, focus, activation, and rebuild. For the engine-owned Back and Pause, eligibility is always `true` (1.3, 5.1). For real items it is derived from the element:

- `element.isConnected`
- non-zero size
- not `display:none` / `visibility:hidden` on itself or any ancestor (use `element.checkVisibility()` when available)
- not `inert`
- not `disabled` (including a disabled `<fieldset>` ancestor)
- not `aria-disabled="true"`

Eligibility is recomputed on every rebuild and on demand; it is **re-checked immediately before moving focus and before calling `click()`**. A group is **skipped** when it has no eligible real item (only its Pause and Back are left), except the first group of the screen, which is never skipped (2.3).

### Stable ids

Stable id = `groupId/localId` where `localId` is the app-provided `ScanItemSpec.id`. Because `localId` identifies the control (not its position), the Highlight reconciles by id after page changes (8.2). On rebuild, an item whose `(groupId, localId)` already existed reuses its id.

### Configuration

```ts
export interface ResolvedConfig {
  switchKey: SwitchKey;        // ' ' default
  extraSwitchKey: SwitchKey | null;
  scanSpeedMs: number;         // clamped [600, 3000]; 1000 default
  debounceMs: number;          // clamped [0, 1000]; 250 default
  postSelectDelayMs: number;   // default = scanSpeedMs
  budget: number;              // default Infinity
}
```

Scan speed: non-numeric/missing → 1000 ms + `console.warn` (6.2); out-of-range → clamp to 600/3000 (6.3). Debounce: clamped [0, 1000], default 250 (3.8). These are verified by table-driven unit tests, not property tests.

## Scanning State Machine

States own: the current **focus** (group or item), the current **level** (group vs item), the **active tree** (screen or dialog), and whether the timer is running.

### States

| State | Focus | Timer | Meaning |
|---|---|---|---|
| `Paused` | first eligible group (on load) or current focus | off | Frozen Highlight. Initial state on load (5.6); thereafter entered only by activating the Pause item (5.5). Press → `resume` (5.4) |
| `ScanningGroups` | a group | on | Advance group→group, skipping groups with no eligible real item (2.1, 2.3) |
| `ScanningItems` | an item | on | Advance item→item within the entered group, wrapping (2.2) |
| `PostActivate` | the just-activated item | off (delay) | Waiting `postSelectDelayMs`; presses ignored (4.1, 5.7) |

A **dialog** is a context flag, not a state: it swaps the active tree (screen ↔ dialog) and saves one snapshot `{tree, level, focusId}`. The same four states operate on the dialog's tree. Only one dialog level is allowed (9.4).

### State diagram

```mermaid
stateDiagram-v2
    [*] --> Paused: start; highlight on first eligible group
    Paused --> ScanningGroups: press → resume (focus is a group)
    Paused --> ScanningItems: press → resume (focus is an item)
    ScanningGroups --> ScanningGroups: advance → next eligible group (skip groups with no eligible real item)
    ScanningGroups --> ScanningItems: press → enter group, focus first eligible item
    ScanningItems --> ScanningItems: advance → next eligible item (wrap)
    ScanningItems --> PostActivate: press on action/home → activate (click once)
    ScanningItems --> ScanningGroups: press on Back → back
    ScanningItems --> Paused: press on Pause → pause (synthetic, no click)
    PostActivate --> PostActivate: press → ignored (no event)
    PostActivate --> ScanningGroups: delay end → resume scanning
```

**Dialog = context flag, not a state.** `openDialog` saves `{tree, level, focusId}` and swaps the active tree to the dialog tree (which carries its own Back item). Back pressed inside a dialog closes it and restores the snapshot. One level only (Req 9.4).

### Transition table

State transitions (same in screen and dialog context):

| From | Event | Guard | To | Actions / Events |
|---|---|---|---|---|
| `Paused` | press | focus is group | `ScanningGroups` | emit `resume`; start timer (5.4, 5.6) |
| `Paused` | press | focus is item | `ScanningItems` | on Pause/Back: focus ← first eligible real item of the group; emit `resume` (+ `highlight` if moved); start timer (5.4) |
| `ScanningGroups` | advance | — | `ScanningGroups` | focus ← next eligible group (skip groups with no eligible real item); emit `highlight` (2.1, 2.3) |
| `ScanningGroups` | press | — | `ScanningItems` | enter group; focus ← first eligible item; emit `enter`, `highlight` (3.1) |
| `ScanningItems` | advance | — | `ScanningItems` | focus ← next eligible item (wrap last→first); emit `highlight` (2.2) |
| `ScanningItems` | press | kind action/home | `PostActivate` | re-check eligibility; `click()` once; emit `activate`; start delay (3.2, 3.5, 4.1) |
| `ScanningItems` | press | Back (screen) | `ScanningGroups` | focus ← containing group; emit `back`, `highlight` (3.3) |
| `ScanningItems` | press | Back (dialog) | `ScanningGroups` | close dialog; restore snapshot; emit `back`, `highlight` (9.1–9.3) |
| `ScanningItems` | press | kind pause | `Paused` | no click (synthetic); emit `pause` only (5.2) |
| `PostActivate` | press | — | `PostActivate` | ignored; no event, no action (5.7) |
| `PostActivate` | delay end | same screen | `ScanningGroups` | focus ← containing group; emit `highlight` (4.2) |
| `PostActivate` | delay end | dialog opened | `ScanningGroups` | save snapshot; active tree ← dialog; focus ← dialog first eligible group; emit `highlight` (4.3, 9.1) |
| `PostActivate` | delay end | screen changed | `ScanningGroups` | rebuild tree; focus ← first eligible group; emit `highlight` (4.3, 8.1) |
| any | page change | — | same | rebuild (transactional); keep focus by stable id if eligible else next eligible; emit `highlight` if changed (8.1, 8.2) |

Dialog context operations (flag, not a state):

| Operation | Effect | Req |
|---|---|---|
| `openDialog(spec)` | save snapshot `{tree, level, focusId}`; active tree ← dialog tree (has Back); focus ← dialog first eligible group; state ← `ScanningGroups`. Throws `DialogAlreadyOpenError` if open. | 9.1, 9.4 |
| close (API / app removal / Back in dialog) | restore snapshot; focus ← saved `focusId` if eligible else first eligible group; emit `highlight`; clear snapshot. | 9.2, 9.3 |

### reachCost and maxReachCost (Requirement 13)

`reachCost(item)` = Highlight advances + accepted Presses from the start state to activating the item, along the scan-order path (you cannot skip ahead). Let the eligible group order be `G₀, G₁, …` (excluding Back-only groups) and within `Gᵢ` the eligible item order be `Iᵢ,₀, …, Iᵢ,ₘ₋₁` (Back last). From `Paused`:

1. press → `ScanningGroups` on `G₀` (resume — **1 press**)
2. advance `i` times to `Gᵢ` (**i advances**)
3. press → enter `Gᵢ`, focus `Iᵢ,₀` (enter — **1 press**)
4. advance `p` times to `Iᵢ,ₚ` (**p advances**)
5. press → activate (**1 press**)

`reachCost(Iᵢ,ₚ) = i + p + 3`. The constant `3` = resume + enter + activate presses. `maxReachCost = max over eligible items in non-skipped groups`. At `setTree`, `maxReachCost > budget` → `BudgetExceededError` (13.2).

**Property tests compute the expected `maxReachCost` with a separate reference function written in the test** (derived independently from the generated tree), then assert the engine's `getMaxReachCost()` matches and is ≤ budget — never call the engine's own function to compute the expected value (that would be circular).

### Why this machine satisfies No Dead Ends (Requirement 14)

From any reachable state, a finite sequence of accepted Presses **and timer advances** reaches group-level scanning of the home screen: pressing **Back** returns to group level (or closes a dialog and restores the snapshot), and the **Home item** in the first group of every non-home screen returns to the home screen. Advances are needed because in single-switch scanning the Highlight must advance onto Back before a press can use it. The property test verifies this by graph reachability over the FSM.

## Key Flows

### Initial load and activation

```mermaid
sequenceDiagram
    participant App
    participant E as ScanEngine
    participant Log as Event Log
    App->>E: setTree(spec)
    E->>E: build+validate tree (transactional); maxReachCost ≤ budget
    App->>E: start()
    E->>E: Paused, focus = first eligible group, timer off
    App->>E: press
    E->>Log: resume
    E->>E: ScanningGroups (timer on)
    E->>E: advance to Gᵢ; press → enter Gᵢ
    E->>Log: enter(Gᵢ), highlight(Iᵢ,₀)
    E->>E: advance to Iᵢ,ₚ; press (action)
    E->>E: re-check eligibility; click() once; → PostActivate
    E->>Log: activate(Iᵢ,ₚ)
    E->>E: delay end, same screen → ScanningGroups, focus = Gᵢ
    E->>Log: highlight(Gᵢ)
```

### Dialog open and close

```mermaid
sequenceDiagram
    participant App
    participant E as ScanEngine
    participant Log as Event Log
    App->>E: openDialog(dialogSpec) [throws if open]
    E->>E: save snapshot {tree,level,focusId}; active tree ← dialog (has Back)
    E->>E: focus = dialog first eligible group; state = ScanningGroups
    E->>Log: highlight(dialogGroup)
    Note over E: scanning proceeds on dialog tree; Back closes it
    App->>E: closeDialog() (or app removes dialog, or Back pressed)
    E->>E: restore snapshot; focus = saved focusId if eligible else first eligible group
    E->>Log: highlight(restoredTarget)
```

### Live page change

```mermaid
sequenceDiagram
    participant W as MutationObserver
    participant T as tree.ts
    participant E as engine.ts
    W->>T: mutation batch (add/remove/reorder/hide/disable/enable)
    T->>T: rebuild candidate (transactional); reuse stable ids; append Back; validate Home
    T->>E: new ScanTree (only if valid)
    E->>E: focus by stable id still eligible? keep; else next eligible
    E->>E: discard refs to removed elements
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Redundancy reflection (consolidation)

We keep property-based tests **only** for the 7 invariants plus Event Log integrity (8 properties total). Redundancies resolved:

- **Hidden/Disabled Safe (Property 3)** subsumes 7.1 (skip hidden/disabled) and 7.2 (highlight/activate only eligible) — both reduce to "no ineligible item is ever highlighted or activated."
- **Valid Focus (Property 7)** subsumes 7.3 (focus becomes ineligible → next eligible) and 8.2 (keep by stable id else next eligible) — both reduce to "the Highlight always points at an existing, eligible target."
- **One Press One Action (Property 4)** subsumes 3.4 (only enter groups / activate items) and 3.5 (exactly one `click()`); the set now includes `pause` (Pause is synthetic, emits only `pause`, no click).
- **Dialog Focus (Property 6)** subsumes 9.1–9.3 and 4.3 (dialog/screen-change follow Dialog Focus rules).
- Config clamping (3.8, 6.2, 6.3), debounce/accepted-press rules (3.7), scan-speed timing (6.1, 6.4), Home-required error (1.4), and built-tree structural checks (1.1–1.3) are **table-driven unit tests, not property tests**.
- Accessibility (10.1, 10.3, 10.4, 10.5) is **Playwright integration tests only**, removed from property tests.

### Property 1: Reachable (maxReachCost within budget)

For any generated scan tree, the engine's `maxReachCost` equals the value computed by an independent reference function `max over eligible items in non-skipped groups of (i + p + 3)` and does not exceed the budget; and for any generated tree whose `maxReachCost` would exceed the budget, `setTree` throws `BudgetExceededError`. The reference function is written in the test and derived from the generated tree independently — it never calls the engine's `getMaxReachCost()`.

**Validates: Requirements 13.1, 13.2**

### Property 2: No Dead Ends

For any generated scan tree (including trees with dialogs and Back-only groups) and every reachable state, a finite sequence of accepted Presses **and timer advances** reaches group-level scanning of the home screen. Advances are needed because the Highlight must advance onto Back before a press can use it.

**Validates: Requirements 14.1**

### Property 3: Hidden or Disabled Safe

For any generated scan tree containing hidden or disabled items (including ancestor-hidden, inert, detached, and disabled-fieldset items), across any generated sequence of page changes, advances, and accepted Presses, no hidden or disabled ScanItem is ever highlighted or activated — every highlighted and activated target is eligible at that moment.

**Validates: Requirements 15.1, 7.1, 7.2**

### Property 4: One Press, One Action

For any generated scan tree and accepted-Press sequence, each accepted Press produces at most one event from `{enter, activate, back, pause, resume}` and at most one `element.click()` call. A synthetic Back or Pause produces its event without a `click()`; a real action/home activation produces at most one `click()`.

**Validates: Requirements 16.1, 3.4, 3.5**

### Property 5: Speed Does Not Change Order

For any generated scan tree and the same state-relative action sequence, the sequence of highlighted target ids recorded in the Event log is identical at any two scan speeds in 0.6–3 s, differing only in timestamps.

**Validates: Requirements 17.1**

### Property 6: Dialog Focus

For any generated scan tree with dialogs and any open/close sequence, opening a Dialog moves the Highlight to the Dialog's first eligible ScanGroup, and closing that Dialog (by API, app removal, or Back pressed inside the dialog) restores the Highlight to the target that immediately preceded the opening if that target is still eligible, otherwise to the first eligible ScanGroup of the screen.

**Validates: Requirements 18.1, 9.1, 9.2, 9.3, 4.3**

### Property 7: Valid Focus

For any generated scan tree (including removed-at-runtime items), across any sequence of page changes, advances, and accepted Presses, the highlighted target always exists in the current scan tree and is eligible; when the current focus becomes ineligible, the Highlight moves to the next eligible target in scan order (reconciled by stable id).

**Validates: Requirements 19.1, 7.3, 8.2**

### Property 8: Event Log Integrity

For any generated scan tree and any sequence of advances and accepted Presses, each Highlight move, group entry, activation, Back use, pause, and resume records the corresponding event; every entry has `seq` (a monotonic integer from 0), `t` (Scheduler time), `type` in `{highlight, enter, activate, back, pause, resume}`, and a target id; and `getEvents()` returns entries in `seq` order (empty when none recorded).

**Validates: Requirements 11.2, 11.3, 11.4**

## Error Handling

The engine fails fast and descriptively at trust boundaries (tree build, configuration, dialog management) and never silently degrades the Last Exit guarantee.

| Condition | Trigger | Behavior | Req |
|---|---|---|---|
| Home item missing | `setTree` on a non-home screen whose first group has no eligible Home item | Throw `HomeMissingError` naming `screenId`; previous tree kept (transactional) | 1.4 |
| Home becomes ineligible mid-run | live change makes the first-group Home ineligible | Log `integration-error` event + `console.error`; never silently continue | 1.4 |
| Unplaceable control | `ScanItemSpec` that cannot be placed (e.g. `null` element, unknown `kind`) | Throw `UnplaceableControlError` identifying the control; already-placed controls kept | 1.5 |
| Budget exceeded | `setTree` where `maxReachCost > budget` | Throw `BudgetExceededError` reporting `maxReachCost` and `budget`; previous tree kept | 13.2 |
| Non-numeric / missing scan speed | `scanSpeedMs` is `undefined`, `NaN`, or non-numeric | Resolve to 1000 ms; `console.warn` | 6.2 |
| Scan speed out of range | `scanSpeedMs < 600` or `> 3000` | Clamp to 600 or 3000 (no throw) | 6.3 |
| Debounce out of range | `debounceMs < 0` or `> 1000` | Clamp to 0 or 1000; default 250 when missing | 3.8 |
| Extra switch keys | More than one `extraSwitchKey` provided | Keep the first; ignore the rest (or warn) | 3.9 |
| Second dialog opened | `openDialog` called while a dialog is open | Throw `DialogAlreadyOpenError` | 9.4 |
| Focus becomes ineligible | current target hidden/disabled/removed at runtime | Move Highlight to next eligible target (no throw) | 7.3, 8.2 |
| Dialog closes with prior target ineligible | dialog close, prior target no longer eligible | Move Highlight to the first eligible group of the screen (no throw) | 9.3 |
| Engine destroyed | `destroy()` called | Disconnect observer, detach listeners, clear timer, drop refs; set destroyed flag; subsequent calls are no-ops | 8.3 |

**Invariants the engine never violates even under error:** the Back item remains the last item of every group and stays visible/enabled/present (1.3); each Pause item stays visible/enabled/present just before Back (5.1); an accepted Press never produces more than one event from `{enter, activate, back, pause, resume}` or more than one `element.click()` (16.1).

## Testing Strategy

A dual approach: **property-based tests** verify the 8 universal properties across many generated inputs, and **table-driven unit tests** + **Playwright integration tests** cover concrete examples, configuration, and external DOM behavior not suited to PBT.

### Property-based testing (fast-check)

- **Library:** [fast-check](https://fast-check.dev/docs/core-blocks/properties/) (v4). Each property is one `fc.assert(fc.property(...))` test with **≥ 100 iterations** and a fixed seed (fast-check reports the shrinking counterexample and seed on failure).
- **Tag format** (comment at the top of each property test): `// Feature: scan-core, Property N: <property text>`
- **Determinism:** every property test constructs the engine with an **injectable Scheduler** (a monotonic `now()` counter plus a controllable `setTimeout`/`clearTimeout` that fires advances only when the test advances virtual time). No real time, no real `setTimeout`. This makes the FSM — and every property — deterministic and replayable.
- **Mock elements:** items use lightweight mock `HTMLElement`s (jsdom or hand-rolled) that count `click()` calls and report visibility/enabled state; the engine never knows they are mocks.

#### Generators (fast-check arbitraries)

| Arbitrary | Produces | Used by |
|---|---|---|
| `arbScanTree(opts?)` | a valid `ScanTree` (flat groups, Back appended, Home in first group of non-home screens, Pause injected) with random eligible/hidden/disabled items, action/home kinds, and occasional Back-only groups. **Must include ancestor-hidden, inert, detached, disabled-fieldset, and removed-at-runtime items.** Size bounded by `opts.budget` so `maxReachCost ≤ budget` can hold. | all properties |
| `arbEventSeq` | a sequence of `advance \| press` actions (state-relative) | Properties 2–8 |
| `arbPageChanges` | a sequence of mutations (add/remove/reorder/hide/disable/enable) applied to a tree, each triggering a rebuild | Properties 3, 7 |
| `arbSpeedPair` | two speeds in [600, 3000] | Property 5 |
| `arbDialogTree` | a tree plus a dialog sub-tree, with open/close actions (and optional mutation making the prior target ineligible before close) | Property 6 |

`arbScanTree` is the keystone: it always emits **valid** trees, includes **hidden/disabled** items of every kind (ancestor-hidden, inert, detached, disabled-fieldset, removed-at-runtime), includes **Back-only groups**, includes a **Home item** on non-home screens, and is **budget-bounded** for the Reachable property. Generators compose (e.g. `arbScanTree` + `arbPageChanges` + `arbEventSeq`).

#### Property → test mapping

| # | Property | Generator(s) | Assertion |
|---|---|---|---|
| 1 | Reachable | `arbScanTree({budget})` + oversized variants | independent reference `maxReachCost` == engine value and ≤ budget; oversized → throws |
| 2 | No Dead Ends | `arbScanTree` | BFS over FSM state graph from every reachable state reaches home-screen group level via presses AND advances |
| 3 | Hidden/Disabled Safe | `arbScanTree` + `arbPageChanges` + `arbEventSeq` | every highlighted/activated target is eligible at that step |
| 4 | One Press One Action | `arbScanTree` + `arbEventSeq` (click-counting mocks) | per press: ≤1 of {enter,activate,back,pause,resume}, ≤1 click; Back/Pause → 0 clicks |
| 5 | Speed ≠ Order | `arbScanTree` + `arbEventSeq` + `arbSpeedPair` | `highlight` target-id sequences equal at both speeds; only `t` differs |
| 6 | Dialog Focus | `arbDialogTree` + open/close actions | open → dialog first eligible group; close (incl. Back) → prior if eligible else first eligible group |
| 7 | Valid Focus | `arbScanTree` + `arbPageChanges` + `arbEventSeq` | highlighted target exists in current tree and is eligible after every step |
| 8 | Event Log integrity | `arbScanTree` + `arbEventSeq` | correct event per transition; seq monotonic from 0; fields well-formed; `getEvents()` in seq order, empty when none |

Each property is implemented as a **single** property-based test. Example skeleton:

```ts
// Feature: scan-core, Property 4: One Press, One Action
import fc from 'fast-check';
test('Property 4: One Press, One Action', () => {
  fc.assert(fc.property(arbScanTree(), arbEventSeq(), (tree, actions) => {
    const engine = new ScanEngine({ scheduler: fakeScheduler });
    engine.setTree(toSpec(tree));
    engine.start();
    for (const a of actions) {
      const clicksBefore = totalClicks(tree);
      const before = engine.getEvents().length;
      if (a === 'press') engine.press(); else engine.advance();
      const newEvents = engine.getEvents().slice(before);
      const actionEvents = newEvents.filter(e =>
        ['enter','activate','back','pause','resume'].includes(e.type));
      expect(actionEvents.length).toBeLessThanOrEqual(1);
      expect(totalClicks(tree) - clicksBefore).toBeLessThanOrEqual(1);
    }
  }), { numRuns: 100 });
});
```

### Unit tests (table-driven)

Concrete examples and edge cases, deliberately **not** property tests:

- **Config clamping/defaulting:** scan-speed inputs (`undefined`, `NaN`, `'fast'`, 599, 600, 3000, 3001) → expected clamped value + warning; debounce inputs (-1, 0, 1000, 1001, missing) → clamped value.
- **Accepted-press rules:** keydown/keyup sequences with timestamps; press just under vs. just over `debounceMs`; auto-repeat keydown ignored; held key ignored until `keyup`; window-blur resets held state.
- **Scan-speed timing:** dwell == speed per advance (fake scheduler); mid-dwell speed change keeps remaining dwell, applies new interval from next advance.
- **Home-required error:** home screen without Home (ok); non-home without Home (throws, message names `screenId`); non-home with Home (ok).
- **Built-tree structural checks:** a few representative specs → exactly one root, no nested groups, each control placed once, Back last & always eligible, Pause just before Back in every group (within budget).

### Integration tests (Playwright)

External and DOM behavior not suited to PBT:

- **Accessibility (10.1):** outline width ≥4 px and contrast ratio ≥3:1, tested on **4 fixed backgrounds** via computed styles.
- **DOM focus tracking (10.4):** after each Highlight move, `document.activeElement` is the highlighted target (via the focus manager's `focus({preventScroll:true})`).
- **Reduced motion (10.3):** emulate `prefers-reduced-motion: reduce`; assert the Highlight has no transition/animation.
- **Live region (10.5):** the polite live region's text changes only on `enter`/`activate`.
- **`preventDefault` (3.6):** a native `<button>` as a ScanItem; dispatch the switch key; assert `preventDefault` called and the button's own `click` fires exactly once; assert `preventDefault` is **not** called when focus is in a text input/`textarea`/`contenteditable`.
- **Page-change rebuild (8.1):** add/remove/reorder/hide/disable/re-enable elements; assert a rebuild fires and the Highlight reconciles by stable id.
- **Removed-reference cleanup (8.3):** remove an element and rebuild; assert the tree and event log hold no reference to it.
- **Injectable Scheduler smoke (11.1):** inject a fake Scheduler; assert timestamps come from `now()` and advances are scheduler-driven and deterministic across repeated runs.

### Smoke / build checks

- `packages/scan-core/package.json` has **no UI-framework runtime dependency** (12.1).
- The exported `MIN_ITEM_SIZE` constant equals 44 and the README states the 44×44 px ScanItem app-integration requirement; `ScanGroup` size is not enforced (10.2).

### Test commands

- Property + unit tests (single execution, no watch): `npm test --workspace packages/scan-core -- --run`
- Integration tests (Playwright, headless): `npm test --workspace packages/scan-core -- --run integration`

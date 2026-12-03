# Design Document

## Overview

Monster Lab (`apps/monster-lab`, package `@nevertrapped/monster-lab`) is a static Vite/React/TypeScript app. It lets a visitor pick one of four accessibility "traps" (or a no-trap control), release a simulated one-switch user (the Ghost_User) against a small copy of the Talk Board "Say I am thirsty" task, and watch it either get trapped or escape. The visitor can then apply a one-line code fix and watch the same ghost succeed.

Two pieces of logic move out of `packages/journeys`'s CLI-only runner into a new browser-safe module so that the same decision code drives both the Playwright-based `Journey_Runner` and the in-page Ghost_User:

- **Select_Logic** — the wait-group/press/wait-item/press sequence used to drive one selection with a switch.
- **Failure_Decision** — `decideFailureReason` and its precedence table, turning observed facts into exactly one `FailureReason`.

This module, called the **Shared_Core**, lives in `packages/journeys/src/shared/` and is exported from a new `@nevertrapped/journeys/shared-core` subpath export. It imports no Node, Playwright or Vite module. The existing CLI runner (`runner.ts`, `stepRunner.ts`, `driver.ts`, `press.ts`) is refactored to call into Shared_Core instead of holding its own copy, so every existing journeys test keeps passing unchanged.

Monster_Lab reuses `scan-core`'s real `ScanEngine` for both the lab chrome (`Lab_Engine`) and the task copy (`Task_Engine`). It copies (does not import) the Talk Board style and component conventions (`theme.css`, `ScreenShell`, `ScanGroupView`, `SwitchArea`) into its own `src/` tree, then layers a dark, Halloween-themed skin on top.

## Architecture

```
apps/monster-lab/
  index.html
  journeys/
    run-the-control-and-see-escaped.json
  src/
    App.tsx                     - top-level state machine, Lab_Engine owner
    components/
      ScreenShell.tsx           - copied from talk-board, Halloween-neutral
      ScanGroupView.tsx         - copied from talk-board
      SwitchArea.tsx            - copied from talk-board
      MonsterCard.tsx           - one selectable card
      TaskCopyPanel.tsx         - hosts the Task_Engine tree + Ghost_Cursor + Press_Counter
      TrapReportCard.tsx        - USER_TRAPPED_Card
      EscapedCard.tsx           - ESCAPED_Card
    ghost/
      ghostUser.ts              - drives Task_Engine using Shared_Core's Select_Logic
      ghostDriver.ts            - adapts Task_Engine to the Shared_Core driver contract
    monsters/
      types.ts                  - Monster, Variant, MonsterId types
      surprisePopup.ts
      hiddenButton.ts
      focusThief.ts
      endlessList.ts
      control.ts
      index.ts                  - MONSTERS registry, fixNotes, descriptions
    taskCopy/
      buildTaskCopySpec.ts      - builds the ScanTreeSpec for a Variant's DOM
    theme.css                   - copied base + Halloween overrides
  test/
    monsters/*.test.ts          - one unit test per Monster (broken + fixed)
    ghostUser.test.ts
    trapReport.test.ts
    flow.test.tsx
    properties/*.property.test.ts

packages/journeys/src/
  shared/
    selectLogic.ts              - moved/generalized from stepRunner.ts's runSelectStep core
    failureDecision.ts          - moved from runner/decideFailureReason.ts (re-exported)
    driverContract.ts           - the SelectDriver interface (time source, press action, tree reader)
    index.ts
  runner/
    stepRunner.ts                - now calls shared/selectLogic.ts
    decideFailureReason.ts       - re-exports from shared/failureDecision.ts for compatibility
```

### Why this shape

- **One decision core, two drivers.** `selectLogic.ts` is parameterized entirely over a small `SelectDriver` interface (read tree snapshot, press, wait, now, counter). The CLI supplies a Playwright-backed driver (`packages/journeys/src/runner/driver.ts`, unchanged in its public shape); Monster_Lab supplies a Task_Engine-backed driver (`ghostDriver.ts`). Neither driver nor the decision logic needs to know about the other's environment.
- **Monsters are data + a DOM builder, not forked apps.** Each Monster module exports a pure function `buildVariant(kind: 'broken' | 'fixed'): { container: HTMLElement; spec: ScanTreeSpec }` plus its description and fix note. `control.ts` has only one Variant. This keeps the four traps small, inspectable, and easy to verify against the Requirement 5 facts.
- **No Halloween leakage.** Only files under `apps/monster-lab` reference ghosts, monsters or dark Halloween copy. Shared_Core and the copied Talk Board components stay wording-neutral; Monster_Lab's own `theme.css` and copy (card titles, Fix_Notes, card headings) carry the theme.
- **Determinism by construction.** The Task_Engine is always constructed fresh per Ghost_Run with `scanSpeedMs: 1000` (Ghost_Speed) and `budget: 12`, using `scan-core`'s real scheduler (no fake clock in production code, only in tests). No Monster or Variant reads `Math.random`, `Date.now` or the network — each Variant's DOM/spec is a fixed, hand-authored structure.

## Components and Interfaces

### Shared_Core (`packages/journeys/src/shared/`)

```typescript
// driverContract.ts
export interface SelectDriver {
  read(): Promise<EngineView | null>;
  eventsSince(seq: number): Promise<ScanEvent[]>;
  lookup(query: string): Promise<PageLookup>;
  press(): Promise<void>;           // throws PressBudgetExceededError over budget
  readonly counter: PressCounter;
  msSinceLastPress(): number;
  now(): number;
  wait(ms: number): Promise<void>;
}

// selectLogic.ts
export interface SelectOptions {
  homeScreenId: string;
  highlightTimeoutMs?: number;
  pollMs?: number;
}
export type StepResult =
  | { status: 'passed' }
  | { status: 'failed'; reason?: FailureReason; target?: string; facts?: FailureFacts };

export function runSelectStep(driver: SelectDriver, query: string, opts: SelectOptions): Promise<StepResult>;

// failureDecision.ts (unchanged behavior, moved)
export function decideFailureReason(input: DecisionInput): FailureReason;
export function hasRouteHome(snapshot: TreeSnapshot | null, homeScreenId: string): boolean;
export const FAILURE_PRECEDENCE: readonly PrecedenceRow[];
```

`packages/journeys/src/runner/driver.ts`'s `ScanDriver` becomes a type alias of `SelectDriver`; `stepRunner.ts`'s `runSelectStep` becomes a thin re-export. `packages/journeys/package.json` gains an export entry `"./shared-core": "./src/shared/index.ts"` so Monster_Lab imports it the same way it imports `@nevertrapped/journeys/page-hook`.

### Ghost_User driver (`apps/monster-lab/src/ghost/ghostDriver.ts`)

Adapts a live `ScanEngine` (the Task_Engine) directly, in-process — no `window.evaluate`, no page hook round trip, since the ghost and the engine share the same JS realm:

```typescript
export function createGhostDriver(engine: ScanEngine, counter: PressCounter): SelectDriver {
  // read(): builds an EngineView from engine.getTree()/getState()/getFocusId()/getEvents(),
  //         reusing the same field shapes pageScripts.ts's READ_VIEW_JS produces client-side.
  // press(): calls engine.press() directly (this is "the same press entry point a
  //          Switch_Key keydown uses" per Requirement 4.1 — PressHandler also just calls
  //          engine.press()), increments counter, throws PressBudgetExceededError first
  //          when the next press would exceed budget (checked before calling engine.press()).
  // wait(ms): real setTimeout-based delay (await new Promise(r => setTimeout(r, ms))).
  // now(): performance.now().
  // lookup(): scans the live DOM under the Task_Copy container for an id/label match,
  //           mirroring findOnPageJs's logic without the page.evaluate indirection.
}
```

### Ghost_User runner (`apps/monster-lab/src/ghost/ghostUser.ts`)

```typescript
export interface GhostRunResult {
  outcome: 'escaped' | 'trapped';
  pressesUsed: number;
  pressBudget: number;
  autopsy?: Autopsy;       // only when trapped; built with buildAutopsy from Shared_Core's autopsy builder
}

export async function runGhost(engine: ScanEngine, homeScreenId: string): Promise<GhostRunResult> {
  // 1. counter = { used: 0, budget: 12 }
  // 2. driver = createGhostDriver(engine, counter)
  // 3. if engine state is 'Paused', press once (matches runner.ts's own start-up press)
  // 4. r1 = await runSelectStep(driver, 'I am thirsty', { homeScreenId })
  // 5. if r1 failed -> build Autopsy from r1 facts + decideFailureReason inputs, return trapped
  // 6. r2 = await runSelectStep(driver, 'Speak', { homeScreenId })
  // 7. if r2 failed -> same as step 5
  // 8. else -> return { outcome: 'escaped', pressesUsed: counter.used, pressBudget: 12 }
}
```

A 60-second wall-clock guard wraps this call in `App.tsx` (per Requirement 9.5): if `runGhost` has not resolved within 60s, the UI abandons the run, calls `engine.destroy()`, and shows the stop message with "Try again".

### Monsters (`apps/monster-lab/src/monsters/`)

```typescript
export type MonsterId = 'surprise-popup' | 'hidden-button' | 'focus-thief' | 'endless-list' | 'no-monster';
export type VariantKind = 'broken' | 'fixed' | 'control';

export interface MonsterDef {
  id: MonsterId;
  title: string;                 // "Surprise popup", ...
  description: string;           // one-line plain English
  fixNote: string;               // present on all but 'no-monster'
  expectedFailureReason?: FailureReason; // absent for 'no-monster'
  buildVariant(kind: 'broken' | 'fixed' | 'control'): { container: HTMLElement; spec: ScanTreeSpec };
}

export const MONSTERS: readonly MonsterDef[]; // the five cards, in display order
```

Each Monster's `buildVariant` constructs the Task_Copy DOM (phrase group "Needs" with "I am thirsty", action group with "Speak") using the same `data-scan-group`/`data-scan-id` convention `ScanGroupView` uses, then applies its trap:

- **Surprise_Popup**: `onSelect` for "I am thirsty" opens a dialog (via `engine.openDialog`) built with `isHome: true` and only an "OK" item — no Back-closing route, no Home item — reproducing the `dialog-trap` fixture pattern from `packages/journeys/test/fixtures/dialog-trap`. Fixed_Variant instead builds the dialog with a "Back" affordance that calls `engine.closeDialog()`.
- **Hidden_Button**: the "Speak" element is given `style.display = 'none'` in the broken spec/DOM. Fixed_Variant removes that style.
- **Focus_Thief**: the "Speak" element exists in the DOM but is appended outside any `data-scan-group` container and omitted from the `ScanTreeSpec.groups[...].items` passed to `buildScanTree` — reproducing the `outside-group` fixture pattern. Fixed_Variant places it back inside the actions group's spec.
- **Endless_List**: a paged list. "Needs" holds 40 items in total, 5 per page, with a "More" scan item first on pages 1–7 (first, so a run stays short at Ghost_Speed); "I am thirsty" is the last item, on page 8. Selecting "More" swaps the DOM page and calls `engine.setTree` then `engine.resume()` from the `attach(engine)` hook (as `surprisePopup.ts` does). Each "More" costs 2 real presses, so 7 Mores = 14 > 12. The Task_Engine does NOT pass scan-core's `budget` (reach cost; it rejects 40-item trees). The 12 is the PressCounter budget.
  - **Ghost rule (task 4.2):** `runSelectStep` fails at once with "not in any scan group" and 0 presses when its target is not in the current tree, even if "More" exists. So `runGhost` must first loop: while the live tree has no "I am thirsty" item and has a "More" item, `await runSelectStep(driver, 'More', opts)` and return its failure if it fails. Then it runs `runSelectStep(driver, 'I am thirsty', opts)`. After 6 Mores (12 presses) the 7th "More" is in the tree and its first press would be press 13, so `runSelectStep` fails with "press budget exceeded" exactly (precedence row 5). The same doc comment sits above `buildEndlessList` in `endlessList.ts`.
  - Fixed_Variant splits the 40 items into groups of 5 with "I am thirsty" in the first group, so the whole Task_Goal takes 4 presses.
- **Control**: a plain, untrapped Task_Copy — equivalent to Talk Board's own "Needs"/"actions" groups, trimmed to the two controls the Task_Goal needs.

### App state machine (`apps/monster-lab/src/App.tsx`)

States, mirroring Talk Board's single-component style (no external state library):

```
'picking'              -- no card chosen, or card chosen but ghost not yet released
'running'              -- a Ghost_Run is in progress
'trapped'              -- last run ended with a Failure_Reason (USER_TRAPPED_Card shown)
'escaped'              -- last run finished the Task_Goal (ESCAPED_Card shown)
```

Transitions:

- select a Monster_Card (any state) → `picking`, chosen = that id, Task_Copy shows its `broken` (or `control`) Variant, Press_Counter = 0, result card cleared.
- select "Release the ghost user" while `picking` and a card is chosen → `running`; starts `runGhost`.
- `runGhost` resolves `escaped` → `escaped`.
- `runGhost` resolves `trapped` → `trapped`; Lab_Engine focus moves to "Show the fix" item.
- select "Show the fix" while `trapped` → Task_Copy swapped to that Monster's `fixed` Variant, Fix_Note shown, Press_Counter = 0, result card cleared, immediately re-enters `running` with a new `runGhost` call.
- select "Try another monster" while `escaped` → `picking`, chosen = none.

The Lab_Engine (one `ScanEngine` instance for the whole app's controls: 5 Monster_Cards, release, show-the-fix, try-another, try-again, each inside one group with a visible Back item) is rebuilt via `setTree` whenever the visible control set changes, following the same `installTree`-after-layout pattern Talk Board's `App.tsx` uses. It is paused while a Ghost_Run is in progress and a press then does nothing (Requirement 10.7); every run ends by itself (finish, trap, or the 60 s stop), and the Lab_Engine resumes on the result. On a result it enters the Next group, and group-level highlights do not scroll the page until the visitor presses, so the result card stays in view.

### USER_TRAPPED_Card / ESCAPED_Card

`TrapReportCard` takes the `GhostRunResult.autopsy` (an `Autopsy` from Shared_Core's existing `autopsyBuilder.ts`) and `GhostRunResult.names` (button text of the last item, and the control it was stuck on). It leads with Reason, Step and a plain-English Hint (one per `FailureReason`, kept in the app), then Presses as "N of 12", Target and Stuck on; screen, group, item and journey sit under a small "Details" line with plain names. Labels and Reason text come from `AUTOPSY_LABELS` and `FailureReason`; the CLI keeps `REPAIR_HINTS`. Fields present in the `Autopsy` object are shown; fields absent are omitted, matching `buildAutopsy`'s "observed facts only" contract.

## Data Models

```typescript
// apps/monster-lab/src/monsters/types.ts
export interface MonsterDef { /* see above */ }

// Task_Copy ScanTreeSpec (built per Variant) — reuses scan-core's existing types directly:
import type { ScanTreeSpec, ScanGroupSpec, ScanItemSpec } from '@nevertrapped/scan-core';

// Ghost run outcome, shown directly by TrapReportCard / EscapedCard:
export interface GhostRunResult {
  outcome: 'escaped' | 'trapped';
  pressesUsed: number;
  pressBudget: number;
  autopsy?: Autopsy; // from @nevertrapped/journeys's existing autopsy types
}
```

No persistence layer: `Seed`-style determinism comes from fixed Variant structure and fixed engine config, not from stored state. `localStorage`/network are not used anywhere in `apps/monster-lab`.

## Error Handling

- **`buildScanTree` throws (e.g. Endless_List spec malformed, Focus_Thief's missing-from-tree Speak element)**: caught at the call site (`App.tsx`'s tree-install function, matching Talk Board's `installTree` try/catch), logged with `console.error`, previous tree kept — the app never silently shows a blank screen.
- **`runGhost` throws an unexpected error** (not a budget/engine error): treated the same as a stuck run — builds an autopsy with a `note` field (as `runner.ts`'s `failedWithNote` does for the CLI) and shows the USER_TRAPPED_Card so the visitor always gets a card, never a silent hang.
- **60-second overall timeout**: a `setTimeout` guard race-started alongside `runGhost`; on firing, `engine.destroy()` stops the Task_Engine, the UI shows "The ghost user stopped. Try again." with a "Try again" action that restarts the same Variant's run.
- **`PressBudgetExceededError` from the ghost driver's `press()`**: propagates up through `runSelectStep` exactly as it does for the CLI driver (`decide('in-tree', itemState, true)` path in `stepRunner.ts`), producing the `'press budget exceeded'` reason — no special-casing needed in Monster_Lab.
- **Dialog already open (`DialogAlreadyOpenError`)**: cannot occur in practice because Surprise_Popup's dialog only opens once per run before any Back/close path exists; guarded defensively in the Monster's `onSelect` handler (checks `engine.isDialogOpen()` before calling `openDialog`).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Choosing a card marks only that card

For any sequence of Monster_Card selections, after the most recent selection, exactly the most recently selected card is marked "Chosen" and every other card is unmarked.

**Validates: Requirements 1.3**

### Property 2: Chosen card determines the shown Variant

For any Monster_Card the visitor selects, the Task_Copy shown afterward is that card's Broken_Variant, or the Control_Variant when "No monster" was selected, and no other Monster's Variant.

**Validates: Requirements 1.4**

### Property 3: Choosing a new card resets run state

For any prior app state (no run, an in-progress run's result, a USER_TRAPPED_Card, or an ESCAPED_Card) and any Monster_Card selection that follows, the result card is removed, the Press_Counter reads 0, and the Task_Copy shows the newly chosen Monster's Broken_Variant (or Control_Variant).

**Validates: Requirements 1.6, 2.5, 7.8**

### Property 4: Release starts exactly one run against the shown Variant

For any Monster_Card chosen and any number of times the visitor selects "Release the ghost user" while a run is already in progress, exactly one Ghost_Run is started, against the Variant that was shown at the moment of the first "Release" selection, and every extra selection during that run has no further effect beyond showing the in-progress text.

**Validates: Requirements 2.2, 2.4**

### Property 5: Every press increases the counter by exactly one

For any Ghost_Run and any press the Ghost_User sends to the Task_Engine during it, the Press_Counter shown afterward equals the Press_Counter shown before plus one.

**Validates: Requirements 3.2**

### Property 6: Press counter text format holds for every value

For any number of presses N sent so far during a Ghost_Run (0 through the Press_Budget), the Press_Counter is shown as the exact text "Presses: N of 12".

**Validates: Requirements 3.3**

### Property 7: Ghost_Cursor tracks the Task_Engine's highlight

For any sequence of highlight events the Task_Engine emits during a Ghost_Run, the Ghost_Cursor shown on screen is on the group or item named by the most recent highlight event.

**Validates: Requirements 3.1**

### Property 8: Select_Logic reaches any in-budget target through wait/press/wait/press only

For any scan tree built from a Variant's spec and any target that is in some scan group, not hidden or disabled, and reachable within the Press_Budget, running the Shared_Core's Select_Logic against that tree selects the target by waiting for its group's highlight, pressing, waiting for its item's highlight, and pressing again, sending no other kind of input.

**Validates: Requirements 4.1, 4.3**

### Property 9: Failure reason always comes from the Shared_Core decision table

For any facts the Ghost_User observes when it cannot continue (target resolution, element state, route-home state, presses used against budget), the Failure_Reason it reports equals `decideFailureReason` applied to those same facts.

**Validates: Requirements 4.4**

### Property 10: Each Monster's Broken_Variant yields exactly its own expected reason

For any of the four Monsters, running the Ghost_User against that Monster's Broken_Variant ends the Ghost_Run with a Failure_Reason, and that Failure_Reason equals that Monster's documented expected Failure_Reason and no other value.

**Validates: Requirements 5.2, 5.3, 5.4, 5.5, 5.7**

### Property 11: USER_TRAPPED_Card appears for every failing outcome

For any Ghost_Run that ends with a Failure_Reason, the Monster_Lab shows the USER_TRAPPED_Card headed "USER TRAPPED", and for any Ghost_Run that finishes the Task_Goal, it shows the ESCAPED_Card headed "ESCAPED" instead.

**Validates: Requirements 6.1, 8.1**

### Property 12: Trap_Report shows exactly its observed facts, in plain English, Reason first

For any observed facts, the USER_TRAPPED_Card shows Reason, Step, Hint, Presses and Target first (when observed), then Check, Screen, Last highlighted group, Last highlighted item and Journey under "Details", and no row for a fact that was not observed. Labels equal Shared_Core's `AUTOPSY_LABELS`; the Reason row shows the plain-English reason for the `FailureReason`, and the Check row shows the `FailureReason` value itself; the Hint equals the app's plain hint for that reason; Presses reads "N of B".

**Validates: Requirements 6.2, 6.3, 6.4**

### Property 13: Displayed press numbers always match engine counters

For any Ghost_Run, whether it ends trapped or escaped, the Press_Budget shown is 12 and the presses-used number shown equals the number of presses the Ghost_User actually sent during that run.

**Validates: Requirements 6.5, 8.2**

### Property 14: "Show the fix" swaps only the chosen Monster's own Fixed_Variant

For any of the four Monsters whose Broken_Variant is shown with its USER_TRAPPED_Card up, selecting "Show the fix" replaces the Task_Copy with that same Monster's Fixed_Variant, shows that same Monster's own Fix_Note text, and never shows a different Monster's Variant or Fix_Note.

**Validates: Requirements 7.2, 7.3, 7.4, 7.5, 7.6, 7.7**

### Property 15: Every Fixed_Variant (and the Control_Variant) finishes within budget

For any of the four Monsters' Fixed_Variant, or the Control_Variant, running the Ghost_User against it finishes the Task_Goal using no more than 12 presses.

**Validates: Requirements 5.8, 7.9**

### Property 16: Repeated runs on the same Variant are deterministic

For any Variant, running the Ghost_User against a freshly created Task_Engine for that Variant twice gives the same outcome (the same Failure_Reason, or both finishing) and the same number of presses used both times.

**Validates: Requirements 9.2**

### Property 17: Ghost_Speed is enforced regardless of prior settings

For any scan speed value a prior run or saved setting might have left on an engine, starting a new Ghost_Run configures the Task_Engine's scan speed to 1000 ms before the run begins.

**Validates: Requirements 9.3**

### Property 18: Lab_Engine key handling matches scan-core's own press contract

For any sequence of Switch_Key keydown/keyup events, including held-key repeats, the number of Lab_Engine presses registered equals the number of non-repeat keydown events, matching `PressHandler`'s documented debounce and repeat behavior.

**Validates: Requirements 10.3**

### Property 19: Switch_Area taps register one press each

For any number of taps or clicks on the Switch_Area, the Lab_Engine registers exactly that many presses.

**Validates: Requirements 10.6**

### Property 20: Lab_Engine waits during a Ghost_Run, and the run always ends by itself

For any sequence of waits and presses while a Ghost_Run is in progress, the Lab_Engine stays paused, the run is not cancelled and the chosen card stays chosen; when the run ends (here by the 60 s stop) the Lab_Engine scans again.

**Validates: Requirements 10.7**

### Property 21: Every Scan_Item meets the minimum size

For any Scan_Item rendered on any screen of Monster_Lab, its rendered height is at least 64 px.

**Validates: Requirements 11.3**

### Property 22: Theme colour pairs meet contrast minimums

For any text-and-background colour pair and any highlight-outline-and-background colour pair defined in Monster_Lab's theme, the text pair's contrast ratio is at least 4.5:1 and the outline pair's contrast ratio is at least 3:1.

**Validates: Requirements 11.5**

### Property 23: No developer jargon reaches the visitor

For any visible text node rendered by Monster_Lab outside the Trap_Report's field labels, the text contains none of the banned developer words ("ScanItem", "ScanGroup", "invariant", "property-based").

**Validates: Requirements 11.7**

## Testing Strategy

**Unit tests** (one or a few concrete examples each):

- Static/structural checks: five Monster_Cards with correct titles and descriptions (1.1, 1.2); "Pick a monster first" message with nothing chosen (1.5); release action label and in-progress text (2.1, part of 2.4's message); Ghost_Cursor box label with the ghost symbol and "Ghost user" text (3.4); "Speak" produces the caption "I am thirsty" (3.5); Task_Engine constructed with budget 12 and speed 1000 ms (4.2); Shared_Core module has no Node/Playwright/Vite import (4.6, via a source-text check mirroring `packages/journeys`'s existing Node-import test); Surprise_Popup/Hidden_Button/Focus_Thief/Endless_List broken-variant DOM shape and resulting reason, one test per Monster (5.1–5.5, 13.1); Control_Variant finishes within budget (5.8, 13.3); USER_TRAPPED_Card moves focus to "Show the fix" (6.6); both result cards convey state via heading + symbol (6.7, 8.3); "Show the fix" visible only while trapped (7.1); fixed-variant unit tests per Monster (7.4–7.7, 13.2); ESCAPED_Card's "Try another monster" returns to the no-card-chosen state (8.4); No_Monster run never shows USER_TRAPPED (8.5, 13.*); 60-second timeout message and "Try again" action (9.5); Space keydown prevents scroll (10.4); page hook installed on Lab_Engine (10.5); viewport layout with no horizontal scroll at the Small_Viewport and Large_Viewport (11.1, 11.2); dark-theme-only CSS (11.4); reduced-motion removes animation (11.6); disclaimer sentence present (11.8); Halloween wording confined to `apps/monster-lab` and absent from Shared_Core (12.1, 12.3, via source-text grep checks); no import of `apps/talk-board` from `apps/monster-lab` (12.4); Trap_Report holds every fact of `renderAutopsyText`'s output for the same facts (13.5); one end-to-end flow test from card choice through release, USER TRAPPED, Show the fix, to ESCAPED for one Monster (13.6); journey file content and app-not-built fallback (14.1–14.3, 14.5).
- Integration-style: `npm run journeys` runs the new Monster_Lab journey alongside Talk Board's and Family Phone's existing journeys (14.4) — left to the existing CLI/CI flow, not a new unit test.

**Property tests** (minimum 100 iterations each, `fast-check`):

- Properties 1–23 above, each implemented in `apps/monster-lab/test/properties/` (UI/state properties) or added to `packages/journeys/test/property/` where they concern Shared_Core directly (Properties 8, 9). Generators: random sequences of card selections and release presses (Properties 1, 3, 4); random press counts 0–12 (Properties 5, 6, 13); random highlight-event sequences (Property 7); random reachable targets within arbitrary valid trees built with scan-core's own tree arbitraries (Property 8, reusing `packages/scan-core/test/helpers/arbitraries.ts` and `packages/journeys/test/helpers/arbitraries.ts`); random fact tuples for the decision table (Property 9); the four Monsters as the input domain (Properties 10, 14); random observed-fact subsets for autopsy field presence (Property 12); the five Variant kinds as the input domain (Property 15, extended to include Control); the four Monster kinds crossed with two independent runs for determinism (Property 16); random prior scan-speed values (Property 17); random keydown/keyup/repeat sequences (Property 18, reusing `scan-core`'s own `PressHandler` test patterns); random tap counts (Property 19); random time points sampled during a run (Property 20); the enumerated set of rendered Scan_Items across screens (Property 21); the enumerated theme colour pairs (Property 22); random visible text nodes across rendered screens (Property 23).

Each property test is tagged **Feature: monster-lab, Property N: &lt;property text&gt;** and references the corresponding Correctness Property above.

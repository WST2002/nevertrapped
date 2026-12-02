# Implementation Plan: scan-core

## Overview

Implement `packages/scan-core/` as a pure TypeScript package (strict mode, no UI-framework dependency) inside an npm workspaces monorepo. Modules are built in dependency order: `tree.ts`, `scheduler.ts`, `input.ts`, `engine.ts`, `a11y.ts`, `index.ts`. Each module task includes its unit tests. A shared test harness and fast-check generators follow. Then each of the 8 correctness properties from design.md gets its own property-based test sub-task. A final checkpoint runs everything.

Test tooling is Vitest + fast-check, with jsdom for DOM-facing unit tests. Browser behaviour (`checkVisibility`, real focus, `MutationObserver` timing) stays in jsdom here and will be covered by the Playwright journeys package next. The DOM checks (focus, live region, outline, reduced motion, `preventDefault`, rebuild) are covered here by jsdom unit tests in the `a11y`, `input`, and `engine` tasks.

The engine exposes `press()` and `advance()` methods so tests can drive it with a fake Scheduler (design.md, Testing Strategy). Config resolution (clamping and defaults for scan speed and debounce) lives in `engine.ts`.

## Tasks

- [x] 1. Set up workspace and scan-core package
  - [x] 1.1 Create root workspace files
    - Create root `package.json` with `"private": true`, `workspaces: ["packages/*", "apps/*"]`, and a root `test` script that runs the workspaces' tests with `--run`
    - Create root `tsconfig.base.json` with `strict: true`, ES2022 target, `moduleResolution: "Bundler"`, and `lib` including `DOM`
    - Create root `.gitignore` for `node_modules`, `dist`, and coverage. Do not ignore `.kiro/`.
    - _Requirements: 12.1_
  - [x] 1.2 Create the `packages/scan-core` package skeleton
    - Create `packages/scan-core/package.json` named `@nevertrapped/scan-core` with no runtime `dependencies`
    - Add devDependencies `typescript`, `vitest`, `fast-check`, and `jsdom`
    - Add the script `"test": "vitest"` and document `npm test --workspace packages/scan-core -- --run`
    - Create `tsconfig.json` extending the base config, `vitest.config.ts` (jsdom environment, include `test/**/*.test.ts`), and empty `src/` and `test/{property,unit,helpers}` folders
    - Add a smoke test `test/unit/package.test.ts` that reads `package.json` and asserts there are no UI-framework runtime dependencies (react, react-dom, preact, vue, svelte, etc.)
    - Run `npm install` at the repo root
    - _Requirements: 12.1_

- [x] 2. Implement scan tree module (`src/tree.ts`)
  - [x] 2.1 Implement tree types, builder, validation, eligibility, and reachCost
    - Define `ItemKind`, `ScanItem`, `ScanGroup`, `ScanRoot`, `ScanTreeSpec`, `ScanGroupSpec`, and `ScanItemSpec`
    - Define the error classes `HomeMissingError`, `UnplaceableControlError`, and `BudgetExceededError`
    - Build a tree from a spec. Groups are flat. Each control is placed once. An engine-owned synthetic Back item is appended last in every group. A synthetic Pause item is injected into the first group of every screen. Stable id is `groupId/localId`.
    - Validate: at least one group, unique group ids, unique item ids per group, and a Home item that is present and eligible in the first group of non-home screens
    - Make building transactional: validate the whole candidate before returning it, and let the caller keep the previous tree on error
    - Implement a single `isEligible(item)` function. Back and Pause are always eligible. Real items check `isConnected`, size, `checkVisibility()` or a computed-style fallback, `inert`, `disabled` (including a disabled fieldset ancestor), and `aria-disabled`.
    - Implement group skipping for Back-only groups
    - Implement `reachCost` as `i + p + 3` and `maxReachCost` over eligible items in non-skipped groups. Throw `BudgetExceededError` when `maxReachCost > budget`.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.3, 5.1, 7.2, 13.1, 13.2_
  - [x] 2.2 Write unit tests for the tree module
    - Check structure: one root, no nested groups, each control placed once, Back last and always eligible, Pause in the first group of every screen
    - Check Home required: a home screen without Home is OK, a non-home screen without Home throws an error naming the `screenId`, a non-home screen with Home is OK
    - Check an unplaceable control is rejected with its identity and the placed controls are kept
    - Check eligibility cases: hidden, ancestor-hidden, inert, detached, disabled, disabled fieldset, `aria-disabled`
    - Check `maxReachCost` on hand-computed trees, Back-only groups being skipped, and `BudgetExceededError`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.3, 5.1, 13.1, 13.2_

- [x] 3. Implement scheduler module (`src/scheduler.ts`)
  - [x] 3.1 Implement the Scheduler and a fake Scheduler test helper
    - Define the `Scheduler` interface (`now`, `setTimeout`, `clearTimeout`) and `defaultScheduler`, which uses `performance.now` and the host timers
    - Add a generation-counter helper so stale callbacks do nothing. Keep at most one pending callback. Never use `setInterval`.
    - Create `test/helpers/fakeScheduler.ts`: a virtual clock with `now()` and controllable `setTimeout`/`clearTimeout`, plus `advanceBy(ms)`
    - _Requirements: 11.1_
  - [x] 3.2 Write unit tests for the scheduler
    - Check that the fake scheduler fires callbacks only when virtual time advances
    - Check that a stale generation callback is a no-op
    - Check that at most one callback is pending at a time
    - Check that the default scheduler delegates to host timers
    - _Requirements: 11.1_

- [x] 4. Implement input module (`src/input.ts`)
  - [x] 4.1 Implement the press handler
    - Listen to `keydown` and `keyup` for the switch key (default Space) and at most one extra key. Keep the first extra key and ignore the rest.
    - An accepted Press is a non-repeat keydown that arrives at least `debounceMs` after the previous accepted Press, using the Scheduler's `now()`. Ignore auto-repeat and holds until `keyup`. Reset held-key state on window blur.
    - Call `preventDefault` on switch keys, except when focus is in an `input`, `textarea`, or `contenteditable`
    - Call a supplied `onPress` callback. Provide `attach()` and `detach()`.
    - _Requirements: 3.6, 3.7, 3.8, 3.9_
  - [x] 4.2 Write unit tests for the press handler
    - Table-driven keydown/keyup sequences: debounce just under and just over the limit, auto-repeat ignored, hold ignored until `keyup`, blur resets held state, Space and the extra key, a second extra key ignored
    - Check `preventDefault` is called on the switch key and not called in text inputs, textarea, or contenteditable
    - Check that a native button receives exactly one click per accepted Press
    - Check `detach()` removes the listeners
    - _Requirements: 3.6, 3.7, 3.8, 3.9_

- [x] 5. Implement engine module (`src/engine.ts`)
  - [x] 5.1 Implement the core FSM, config, event log, and pause/resume
    - Resolve config: scan speed (non-numeric or missing gives 1000 ms with `console.warn`, otherwise clamp 600–3000), debounce (clamp 0–1000, default 250), `postSelectDelayMs` defaulting to the scan speed, `budget`, and switch keys
    - Implement the states `Paused`, `ScanningGroups`, `ScanningItems`, and `PostActivate`, and the transition table from design.md
    - Start Paused on the first eligible group. The first press emits only `resume`.
    - Group-level advance skips Back-only groups. Item-level advance wraps and skips ineligible items.
    - A press on a group enters it and focuses its first eligible item. A press on an action or Home item re-checks eligibility, calls `element.click()` once, emits `activate`, and enters PostActivate. A press on Back emits `back` and returns to group level. A press on Pause emits only `pause` with no click. Presses in PostActivate are ignored with no event.
    - After the post-activate delay, return to group-level scanning starting at the group of the activated item
    - Implement the event log (`seq` from 0, `t` from the Scheduler, `type`, `targetId`), `onEvent`, and `getEvents`
    - Expose `press()`, `advance()`, `pause()`, `resume()`, `start()`, `getMaxReachCost()`, and `setTree()` (transactional install)
    - _Requirements: 2.1, 2.2, 2.3, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 6.1, 6.2, 6.3, 11.1, 11.2, 11.3, 11.4_
  - [x] 5.2 Implement scan speed changes, live rebuilds, dialogs, and destroy
    - `setScanSpeed(ms)` clamps the value, keeps the remaining dwell on the current focus, and applies the new interval from the next advance
    - Add a `MutationObserver` on the app root that batches mutations into one rebuild scheduled through the Scheduler. The Highlight overlay lives outside the observed root.
    - On rebuild, keep the Highlight on the same stable id if it is still eligible, otherwise move to the next eligible target. Drop references to removed elements. If Home becomes ineligible, log an `integration-error` event and `console.error`.
    - `openDialog(spec)` saves a snapshot `{tree, level, focusId}`, swaps to the dialog tree, focuses the dialog's first eligible group, and throws `DialogAlreadyOpenError` if one is open. `closeDialog()` and Back inside a dialog restore the saved target if eligible, otherwise the first eligible group of the screen. Closing also happens when the app removes the dialog.
    - After PostActivate, follow the Dialog Focus rules if a dialog opened or the screen changed
    - `destroy()` disconnects the observer, detaches listeners, clears the timer, drops references, and makes later calls no-ops
    - _Requirements: 4.3, 6.4, 7.1, 7.3, 8.1, 8.2, 8.3, 9.1, 9.2, 9.3, 9.4_
  - [x] 5.3 Write unit tests for the engine
    - Config table: scan speed (`undefined`, `NaN`, `'fast'`, 599, 600, 3000, 3001) with warnings and clamping, and debounce (-1, 0, 1000, 1001, missing)
    - Timing with the fake Scheduler: dwell equals the scan speed, a mid-dwell speed change keeps the remaining dwell, and `postSelectDelayMs` defaults to the scan speed
    - Start state: initial Paused state, first press emits only `resume`, Pause item emits only `pause` with no click, press while paused emits only `resume`, presses during PostActivate are ignored and leave the log unchanged
    - Check Back and activation behavior, including the return to the activated item's group after the delay
    - Check live rebuild: stable-id focus retention, move to next eligible, removed-reference cleanup, Home becoming ineligible logging an `integration-error`
    - Check dialogs: open and close restore, prior target ineligible, second dialog throws, Back inside a dialog closes it
    - Check `destroy()` and the event log shape
    - Stale timer callbacks: a dwell or post-activate callback that fires after `setTree`/live rebuild, `pause()`, or dialog open/close is ignored (generation counter), checked with a leaky scheduler whose clearTimeout does nothing
    - `destroy()` with a pending dwell timer and with a pending post-activate timer: the timer is cleared, a late callback does nothing, and no event is logged after destroy. Cancellation and replacement are already covered at the `GenerationTimer` level by task 3.2.
    - Check timer safety at the engine level (the generic `GenerationTimer` cases of cancel, replace, and stale-after-cancel are already covered by the finished task 3.2): `destroy()` with a pending dwell, post-select, or rebuild timer leaves nothing pending on the fake Scheduler and a later `advance` does nothing. A stale timer callback fired after a rebuild or `setTree()` is ignored and causes no event.
    - _Requirements: 2.1, 2.2, 3.1, 3.2, 3.3, 3.5, 4.1, 4.2, 4.3, 5.2, 5.4, 5.6, 5.7, 6.1, 6.2, 6.3, 6.4, 8.1, 8.2, 8.3, 9.1, 9.2, 9.3, 9.4, 11.1, 11.3, 11.4_

- [x] 6. Implement accessibility module (`src/a11y.ts`)
  - [x] 6.1 Implement the focus manager, Highlight overlay, and live region
    - Focus manager: move real DOM focus to the highlighted element with `focus({preventScroll: true})`. Synthetic Back and Pause have no element, so show their Highlight on the group's overlay.
    - Highlight overlay: an element outside the app root with an outline of at least 4 px and a colour chosen for at least 3:1 contrast against the target's background. Skip animation when `prefers-reduced-motion` is set.
    - A polite live region that announces only group entry and activation. Use plain wording with no developer terms.
    - Provide `destroy()` to remove the elements
    - _Requirements: 10.1, 10.3, 10.4, 10.5_
  - [x] 6.2 Write unit tests for the accessibility module
    - Check the overlay outline width is at least 4 px, and the contrast ratio is at least 3:1 on four fixed backgrounds, computed from the styles
    - Check `document.activeElement` follows the highlight, and that focus does not scroll the page
    - Check there is no animation when `prefers-reduced-motion: reduce` is mocked
    - Check the live region text changes only on `enter` and `activate`
    - Check the overlay sits outside the observed root and `destroy()` removes the elements
    - _Requirements: 10.1, 10.3, 10.4, 10.5_

- [x] 7. Implement public API (`src/index.ts`)
  - [x] 7.1 Export the public API and wire the modules together
    - Export `ScanEngine`, all public types and error classes, `defaultScheduler`, and a `MIN_ITEM_SIZE = 44` constant
    - In `start()`, create the press handler (`input.ts`) and the a11y manager (`a11y.ts`). Route accepted Presses to the engine, and route engine events to the focus manager, overlay, and live region.
    - Add `packages/scan-core/README.md` that states the 44×44 px minimum ScanItem size as an app-integration requirement, that ScanGroup size is left to the app, and that scan-core has no UI-framework dependency
    - _Requirements: 3.6, 10.2, 10.4, 10.5, 12.1_
  - [x] 7.2 Write unit tests for the public API wiring
    - Check the exports and `MIN_ITEM_SIZE === 44`
    - Add `test/unit/package-import.test.ts`, which imports from the package name `@nevertrapped/scan-core` (not a relative path) and asserts that every public export is defined: `ScanEngine`, `defaultScheduler`, `MIN_ITEM_SIZE`, the error classes (`HomeMissingError`, `UnplaceableControlError`, `BudgetExceededError`, `DialogAlreadyOpenError`), and any other runtime exports. This confirms the `main` and `types` entries and the `index.ts` exports resolve through the workspace link.
    - Check that a real keydown on the document drives the engine through the whole path (resume, enter, activate) and that the native button clicks exactly once
    - Check that engine events update focus, overlay, and live region, and that `destroy()` cleans up everything
    - _Requirements: 3.5, 3.6, 10.2, 10.4, 10.5, 12.1_

- [x] 8. Build the property-test harness and generators
  - [x] 8.1 Create the shared harness in `test/helpers/`
    - Mock elements that count `click()` calls and report visibility, disabled, inert, detached, and fieldset state
    - A `toSpec(tree)` converter and a helper that builds an engine on the fake Scheduler
    - An independent reference function `referenceMaxReachCost(tree)` written from the generated tree only. It must never call `getMaxReachCost()`.
    - A FSM state-graph explorer `exploreStates(tree, opts)` for the No Dead Ends property. It is a breadth-first search over abstract states with Press and timer-advance edges, driving a real engine on the fake Scheduler (abstract state key in task 9.2). It returns the state graph, any unmodelled states, and the per-state shortest path to Home.
    - _Requirements: 11.1, 13.1_
  - [x] 8.2 Create the fast-check arbitraries in `test/helpers/arbitraries.ts`
    - `arbScanTree(opts?)`: always valid, with action and Home kinds, Back-only groups, and hidden, disabled, ancestor-hidden, inert, detached, disabled-fieldset, and removed-at-runtime items. Size is bounded by `opts.budget`.
    - `arbEventSeq` (state-relative `advance | press`), `arbPageChanges` (add, remove, reorder, hide, disable, enable), `arbSpeedPair` (two speeds in 600–3000 ms), and `arbDialogTree` (tree plus dialog plus open/close actions, optionally making the prior target ineligible)
    - _Requirements: 13.1, 14.1, 15.1, 16.1, 17.1, 18.1, 19.1_
  - [x] 8.3 Write sanity tests for the generators
    - Check that every generated tree passes `setTree` validation (unless built as an oversized variant)
    - Check that the generators produce each kind of ineligible item and Back-only groups, using a fixed seed
    - _Requirements: 13.1, 15.1_

- [x] 9. Property tests: Reachable and No Dead Ends
  - [x] 9.1 Write property test for Property 1: Reachable (maxReachCost within budget)
    - File `test/property/p1-reachable.test.ts`. Tag: `// Feature: scan-core, Property 1: Reachable`
    - Assert the engine's `maxReachCost` equals the independent reference value and is within budget, and that oversized trees make `setTree` throw `BudgetExceededError`
    - Use at least 100 runs
    - **Property 1: Reachable (maxReachCost within budget)**
    - **Validates: Requirements 13.1, 13.2**
  - [x] 9.2 Write property test for Property 2: No Dead Ends
    - File `test/property/p2-no-dead-ends.test.ts`. Tag: `// Feature: scan-core, Property 2: No Dead Ends`
    - Use `exploreStates` from task 8.1 over bounded generated trees from `arbScanTree` and `arbDialogTree` with small bounds. Do a breadth-first search over EVERY reachable abstract engine state, starting from the initial state.
    - The abstract state is `(screen/dialog, level, focus stable id, paused, post-activate)`.
    - There are two edges from each state: a Press, and a timer advance through the fake Scheduler.
    - Assert that every reachable state has a path to home group-level scanning (Home). Fail on any reachable state that has no path home.
    - Fail on any state the abstract model does not recognise (an unmodelled state).
    - Record the longest shortest-path-to-home and report it in the test output (for example with `console.info` or attached to the test).
    - Use at least 100 generated trees with a fixed seed.
    - **Property 2: No Dead Ends**
    - **Validates: Requirements 14.1**

- [x] 10. Property tests: Hidden or Disabled Safe and Valid Focus
  - [x] 10.1 Write property test for Property 3: Hidden or Disabled Safe
    - File `test/property/p3-hidden-disabled-safe.test.ts`. Tag: `// Feature: scan-core, Property 3: Hidden or Disabled Safe`
    - Over `arbScanTree`, `arbPageChanges`, and `arbEventSeq`, every highlighted or activated target is eligible at that step
    - **Property 3: Hidden or Disabled Safe**
    - **Validates: Requirements 15.1, 7.1, 7.2**
  - [x] 10.2 Write property test for Property 7: Valid Focus
    - File `test/property/p7-valid-focus.test.ts`. Tag: `// Feature: scan-core, Property 7: Valid Focus`
    - After every step, the highlighted target exists in the current tree and is eligible. When the focus becomes ineligible, the Highlight moves to the next eligible target by stable id.
    - **Property 7: Valid Focus**
    - **Validates: Requirements 19.1, 7.3, 8.2**

- [x] 11. Property tests: One Press One Action and Event Log Integrity
  - [x] 11.1 Write property test for Property 4: One Press, One Action
    - File `test/property/p4-one-press-one-action.test.ts`. Tag: `// Feature: scan-core, Property 4: One Press, One Action`
    - Each accepted Press yields at most one event from `{enter, activate, back, pause, resume}` and at most one `click()`. Back and Pause yield no `click()`.
    - **Property 4: One Press, One Action**
    - **Validates: Requirements 16.1, 3.4, 3.5**
  - [x] 11.2 Write property test for Property 8: Event Log Integrity
    - File `test/property/p8-event-log.test.ts`. Tag: `// Feature: scan-core, Property 8: Event Log Integrity`
    - Each transition records the matching event. Entries have `seq` monotonic from 0, `t` from the Scheduler, a valid `type`, and a target id. `getEvents()` is in `seq` order and empty when nothing was recorded.
    - **Property 8: Event Log Integrity**
    - **Validates: Requirements 11.2, 11.3, 11.4**

- [x] 12. Property tests: Speed Does Not Change Order and Dialog Focus
  - [x] 12.1 Write property test for Property 5: Speed Does Not Change Order
    - File `test/property/p5-speed-order.test.ts`. Tag: `// Feature: scan-core, Property 5: Speed Does Not Change Order`
    - Using `arbSpeedPair`, run the same state-relative actions at two speeds and assert the `highlight` target-id sequences are identical, with only `t` differing
    - **Property 5: Speed Does Not Change Order**
    - **Validates: Requirements 17.1**
  - [x] 12.2 Write property test for Property 6: Dialog Focus
    - File `test/property/p6-dialog-focus.test.ts`. Tag: `// Feature: scan-core, Property 6: Dialog Focus`
    - Opening a Dialog moves the Highlight to its first eligible group. Closing it (by API, app removal, or Back) restores the prior target if still eligible, otherwise the first eligible group of the screen.
    - **Property 6: Dialog Focus**
    - **Validates: Requirements 18.1, 9.1, 9.2, 9.3, 4.3**

- [x] 13. Final checkpoint - Ensure all tests pass
  - Run `npx vitest --run` in packages/scan-core and `npm test` at the repo root.
  - Run `npx tsc -p packages/scan-core --noEmit` from the repo root.
  - Run `npm run build --workspace packages/scan-core` only if a `build` script exists in packages/scan-core/package.json (none exists now; do not add one).
  - Add `test/unit/package-import.test.ts` that imports from `@nevertrapped/scan-core` by package name (resolved through the npm workspace link) and checks the public exports from index.ts work: ScanEngine can be constructed and started on a small tree, the error classes and defaultScheduler are exported, and MIN_ITEM_SIZE === 44.
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- All tasks are required. There are no optional tasks.
- Property tests are grouped four to a pair under tasks 9 to 12 so the plan stays within 14 top-level tasks. Each of the 8 properties is still its own sub-task and names its property number and requirements.
- Each property test uses at least 100 runs, a fixed seed, and the fake Scheduler. No real time is used.
- Each task references specific requirements for traceability.
- Browser behaviour (`checkVisibility`, real focus, `MutationObserver` timing) stays in jsdom here and will be covered by the Playwright journeys package next.
- scan-core stays pure TypeScript with no React or other UI-framework dependency.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1", "3.1"] },
    { "id": 3, "tasks": ["2.2", "3.2", "4.1", "6.1"] },
    { "id": 4, "tasks": ["4.2", "6.2", "5.1"] },
    { "id": 5, "tasks": ["5.2"] },
    { "id": 6, "tasks": ["5.3", "7.1"] },
    { "id": 7, "tasks": ["7.2", "8.1"] },
    { "id": 8, "tasks": ["8.2"] },
    { "id": 9, "tasks": ["8.3", "9.1", "9.2", "10.1", "10.2", "11.1", "11.2", "12.1", "12.2"] }
  ]
}
```

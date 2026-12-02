# Implementation Plan: Journey Verifier

## Overview

Build `packages/journeys` in TypeScript. Pure logic comes first (schema, press, target resolution, failure reason, autopsy, step runner, report, CLI helpers), each with its property tests. The I/O shell follows: fixtures, the Playwright runner, and the CLI entry. Every task implements its code, writes its tests (property tests included), and runs them before the task is done. The run command for a task is `npm test --workspace packages/journeys -- --run`.

## Tasks

- [ ] 1. Package scaffold, wiring, page hook, root script, Playwright install
  - [ ] 1.1 Create the package and wire it into the repo
    - Create `packages/journeys` with `package.json` (name `@nevertrapped/journeys`, `exports` for `.` and `./page-hook`, `bin`/scripts, deps on `@nevertrapped/scan-core`, `playwright`, `vite`, dev deps `vitest`, `fast-check`), `tsconfig.json` extending `tsconfig.base.json`, and `vitest.config.ts`
    - Add `src/pageHook.ts` with `NeverTrappedHook`, the `Window` global declaration, and `installNeverTrappedHook(engine, opts)`, where `opts` is optional and may supply `getLastSpoken` (a function returning the last spoken text); `NeverTrappedHook` exposes it only when supplied; export from `src/index.ts`
    - Add the root `package.json` script `journeys` that starts the CLI; confirm the workspace glob picks up the package
    - Run `npm install` and `npx playwright install chromium`
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.6_
  - [ ] 1.2 Write tests for the scaffold and page hook, then run the suite
    - Unit test `installNeverTrappedHook` against a real scan-core engine in a jsdom or stubbed `window`: all five methods exist and are bound to the engine; `getLastSpoken` is present and returns the supplied value when passed in `opts`, and absent when `opts` is omitted
    - Structural tests: package name, workspace membership, root `journeys` script, `./page-hook` export resolves
    - Run `npm test --workspace packages/journeys -- --run` and fix failures
    - _Requirements: 10.1, 10.2, 10.3, 9.8_

- [ ] 2. Journey schema and loader
  - [ ] 2.1 Implement `journeySchema.ts` and `journeyLoader.ts`
    - Define `Journey`, `Step`, `SelectStep`, `ExpectStep` types
    - `validateJourney` and `validateStep` with the fixed check order (`name`, `app`, `maxPresses`, `steps`, then each step) returning `firstInvalidField`
    - `loadJourneys(fs, appsRoot, app?)` with an injected `FileSystem`: glob `apps/<app>/journeys/*.json`, parse JSON, validate, flag app-folder name mismatch, collect `LoadError`s with file path and field; report "no journeys found" for an app with no files
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_
  - [ ] 2.2 Write property and unit tests, then run the suite
    - **Property 1: Journey validation matches the field rules exactly** (**Validates: Requirements 1.2, 1.4**)
    - **Property 2: Step validation matches the shape rules exactly** (**Validates: Requirements 1.3**)
    - **Property 3: App-name mismatch is always flagged** (**Validates: Requirements 1.5**)
    - **Property 4: File selection follows the glob exactly** (**Validates: Requirements 1.1**)
    - Unit tests: invalid JSON text reports the path; empty app gives the "no journeys found" result (1.4, 1.6)
    - Run `npm test --workspace packages/journeys -- --run` and fix failures
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 9.6_

- [ ] 3. Press, target resolution, expectation matching, failure reason decision
  - [ ] 3.1 Implement `press.ts`, `resolveTarget.ts`, `expect.ts`, `decideFailureReason.ts`
    - `press(page, switchKey, counter, clock)`: keydown, 80 ms hold, keyup; throws `PressBudgetExceededError` before any dispatch when over budget; no click, no pointer events, no other keys
    - `resolveTarget`: exact id first, then trimmed case-insensitive label; returns `in-tree`, `outside-tree`, or `not-found`
    - `matchesExpectation` for `text`, `testId`, `spoken` on a `PageState`
    - `decideFailureReason` returns exactly one reason in the fixed order, with the budget check taking priority when `aboutToPress` would exceed the budget
    - Define `FailureReason` and shared types
    - _Requirements: 3.2, 3.3, 3.4, 3.5, 4.1, 4.6, 5.1, 5.2, 5.3, 5.4, 5.5, 5.7_
  - [ ] 3.2 Write property and unit tests, then run the suite
    - **Property 5: Press dispatch only ever sends the switch key, never a click** (**Validates: Requirements 3.2, 3.3, 3.4**)
    - **Property 6: Every dispatched press increases Presses_Used by exactly one** (**Validates: Requirements 3.5, 5.5**)
    - **Property 7: Target resolution finds an item by id or by label regardless of case or spacing** (**Validates: Requirements 4.1**)
    - **Property 9: Expectation matching is exact per kind** (**Validates: Requirements 4.6**)
    - **Property 11: Failure reason decision is total, exclusive, and matches the evidence** (**Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5, 5.7**)
    - Run `npm test --workspace packages/journeys -- --run` and fix failures
    - _Requirements: 3.2, 3.3, 3.4, 3.5, 4.1, 4.6, 5.1, 5.2, 5.3, 5.4, 5.5, 5.7_

- [ ] 4. Autopsy: hints, builder, text, git
  - [ ] 4.1 Implement `repairHints.ts`, `autopsyBuilder.ts`, `renderText.ts`, `gitDiff.ts`
    - `REPAIR_HINTS` with exactly the four fixed sentences, in plain calm wording with no medical, legal, or certification claims
    - `buildAutopsy(obs)`: always includes journey name, app, step index, step; select failures add target, reason, presses used, budget, and the hint; expect failures add expected value and kind and omit reason and hint; every unobserved field is omitted
    - `renderAutopsyText(autopsy)` carries every JSON field as readable text
    - `getChangedFiles(git, lastPassFile)` with an injected `GitLike`: file list, "no earlier passing run recorded", or "cannot compare"; plus a real `GitLike` adapter that shells out to `git` and never throws
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11_
  - [ ] 4.2 Write property and unit tests, then run the suite
    - **Property 12: Autopsy contains exactly the fields observed, shaped by step kind** (**Validates: Requirements 6.1, 6.2, 6.3, 6.7, 6.8, 6.11**)
    - **Property 13: Changed-files lookup reflects the Last_Pass_File state** (**Validates: Requirements 6.4, 6.5, 6.6**)
    - **Property 14: JSON and text Autopsy renderings carry the same facts** (**Validates: Requirements 6.9**)
    - Unit tests: the hint table has exactly the four entries (6.10); autopsy text and JSON content examples (9.6)
    - Run `npm test --workspace packages/journeys -- --run` and fix failures
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 9.6_

- [ ] 5. Step runner with select and expect logic
  - [ ] 5.1 Implement `waitForEvent.ts`, the select/expect step logic, and `stepRunner.ts`
    - `waitForEvent.ts`: event-log polling helpers for `highlight` and `activate` by `targetId`, with the Expect 3-second timeout and the 3x scan speed no-highlight timeout
    - Select-step routine: resolve target; press once on the group highlight, once on the item highlight, then wait for `activate`; if the item is already highlighted, press once at once; on timeout or unresolved target, call `decideFailureReason` with a fresh snapshot
    - Expect-step routine using `matchesExpectation` with the 3-second limit
    - `runSteps(steps, deps)`: stop at the first failure, mark later steps `not-run`, never call step logic for them
    - Define `StepResult` and `JourneyRunResult`
    - _Requirements: 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 5.6_
  - [ ] 5.2 Write property and unit tests, then run the suite
    - **Property 8: Select-step sequencing presses exactly once per highlight stage, or once immediately if already highlighted** (**Validates: Requirements 4.2, 4.3, 4.4, 4.5**)
    - **Property 10: Step execution stops at the first failure and marks the rest not-run** (**Validates: Requirements 4.8, 4.9**)
    - Unit tests with a fake clock and fake event log: Expect step fails after 3 seconds, passes just before (4.7); no-highlight timeout calls the decision function (5.6)
    - Run `npm test --workspace packages/journeys -- --run` and fix failures
    - _Requirements: 4.2, 4.3, 4.4, 4.5, 4.7, 4.8, 4.9, 5.6_

- [ ] 6. Report writer and CLI pure logic
  - [ ] 6.1 Implement `reportWriter.ts`, `selectApps.ts`, `formatReport.ts`
    - `writeReport` (creates `.journeys` if missing, replaces the prior report) and `updateLastPass` (writes the commit only when every journey passed and all apps ran; skips with a short note when there is no git commit)
    - `selectApps` (apps with a `journeys` folder, optional `--app` filter, `unknown-app` error listing known apps), `orderJourneyFiles` (lexicographic by file name)
    - `formatJourneyResult` (name, one mark per step that does not rely on color alone, presses used against budget, autopsy text on failure) and `exitCode`
    - No-apps case: message "no apps with a journeys folder were found under apps/" and exit 1
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7_
  - [ ] 6.2 Write property and unit tests, then run the suite
    - **Property 15: App selection is exactly "has a journeys folder", optionally filtered by name** (**Validates: Requirements 7.1, 7.2, 7.3**)
    - **Property 16: Journey file ordering is lexicographic by file name** (**Validates: Requirements 7.8**)
    - **Property 17: Exit code reflects overall pass/fail** (**Validates: Requirements 7.6, 7.7**)
    - **Property 18: Printed report always names the journey, marks every step, and includes the Autopsy text on failure** (**Validates: Requirements 7.4, 7.5**)
    - **Property 19: Report round-trips every run's facts and fully replaces the prior report** (**Validates: Requirements 8.1, 8.2**)
    - **Property 20: Last-pass commit is written exactly when the run fully passed and covered every app** (**Validates: Requirements 8.3, 8.4, 8.5**)
    - Unit tests: `.journeys` auto-create (8.7); non-git folder note (8.6); no-apps message and exit 1
    - Run `npm test --workspace packages/journeys -- --run` and fix failures
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7_

- [ ] 7. Fixtures and build/serve helper
  - [ ] 7.1 Create the six built static fixtures and the helper
    - Under `test/fixtures/<name>/` create `clean-pass`, `dialog-trap`, `outside-group`, `budget-too-low`, `hidden-target`, and a sixth, `paused-start`, whose engine starts paused (it needs one resume press before scanning begins); `clean-pass` or another fixture also supplies `getLastSpoken` through `installNeverTrappedHook(engine, opts)` so a spoken expectation can be checked; each has `index.html`, an entry script that builds a small scan tree with scan-core, calls `engine.start()` then `installNeverTrappedHook(engine)`, and its own `journeys/<name>.json`
    - Fixture UI text is plain and calm; each page works with the Space key and never scrolls on Space
    - Add a helper that runs `vite build` for a fixture into its own `dist` and serves that `dist` with `vite preview` on a free port, returning `{ url, stop }`
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 2.1, 2.5_
  - [ ] 7.2 Write tests for the helper and fixtures, then run the suite
    - Each fixture builds, serves over HTTP, returns its page, and stops cleanly
    - Each fixture's journey file passes `validateJourney`
    - Run `npm test --workspace packages/journeys -- --run` and fix failures
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 2.1, 2.5_

- [ ] 8. Runner with Playwright and preview, integrated with fixtures
  - [ ] 8.1 Implement `runner.ts`
    - `runJourney(opts, journey)`: fail with a fixed "app not built" result naming `dist` when the folder is missing, without opening a browser; otherwise serve `dist`, launch headless Chromium, open a fresh page per journey, wait up to 10 seconds for `window.__neverTrapped`, set Test Scan Speed 600 ms through the hook, send one resume press if the engine starts Paused
    - Adapt Playwright to `PageLike`, the event log, tree snapshot, and page state; read DOM state (visible text, `data-testid`, hidden or disabled) read-only, with no clicks, no typing, and no changes to the page; drive `runSteps`; build the autopsy from observed facts and `getChangedFiles`
    - Catch any Playwright or process error at the `runJourney` boundary and return a failed result; always close the browser and stop the server; never modify source or `dist`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.6, 3.7, 5.6, 6.1, 6.2, 6.3_
  - [ ] 8.2 Write integration tests against the fixtures, then run the suite
    - `clean-pass` passes every step with presses used within budget (9.3)
    - `dialog-trap` fails with `focus lost / no route back` (9.1)
    - `outside-group` fails with `not in any scan group` (9.2)
    - `budget-too-low` fails with `press budget exceeded` (9.4)
    - `hidden-target` fails with `hidden or disabled` (9.5)
    - Requirement 3.7: the `paused-start` fixture passes only because the runner sends one resume press at the start, and the press counts toward Presses_Used
    - Spoken-expectation case: a journey with a `spoken` Expect step passes when `getLastSpoken` returns the expected text, and fails when it does not or when the hook has no `getLastSpoken`
    - Missing `dist` returns the "app not built" failure with the browser launcher never called (2.2); hook not found fails after the 10-second wait using a short test timeout (2.6); scan speed set through the hook at start (3.1); no state leaks between two journeys (3.6); hash of `dist` is the same before and after a run (2.4)
    - Run `npm test --workspace packages/journeys -- --run` and fix failures
    - _Requirements: 2.2, 2.4, 2.6, 3.1, 3.6, 3.7, 4.6, 9.1, 9.2, 9.3, 9.4, 9.5_

- [ ] 9. CLI entry wiring and end-to-end CLI tests
  - [ ] 9.1 Implement `cli/index.ts`
    - Parse `--app <name>` and `--help` from `process.argv`; compose `selectApps`, `loadJourneys`, `orderJourneyFiles`, `runJourney`, `formatJourneyResult`, `writeReport`, `updateLastPass`, `exitCode` with the real fs, git, and Playwright adapters
    - Validate every journey file before opening any browser; exit 1 on a load error; run one app's journeys one after another in file name order; print each result and each failure's autopsy text; print the git note when needed
    - Write the `.journeys/report.json` file and update the last pass file per the report rules
    - Make `npm run journeys` from the root start this entry
    - _Requirements: 1.4, 1.6, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 10.2_
  - [ ] 9.2 Write end-to-end CLI tests, then run the suite
    - Spawn the CLI against a temporary apps root built from fixtures: all-pass run exits 0 and writes the report and last pass file; a failing fixture exits 1, prints the autopsy text, and leaves the last pass file unchanged
    - `--app unknown-app` prints the name and the known apps and exits 1 (7.3); `--app` with one app leaves the last pass file unchanged (8.5)
    - Invalid journey file exits 1 with the browser launcher never called (1.4); app with no journey files exits 1 (1.6); no apps at all exits 1 with the clear message
    - Run `npm test --workspace packages/journeys -- --run` and fix failures
    - _Requirements: 1.4, 1.6, 7.2, 7.3, 7.6, 7.7, 8.3, 8.4, 8.5, 9.8_

- [ ] 10. README and final full test run
  - [ ] 10.1 Write `packages/journeys/README.md`
    - Explain the Journey format (fields, step kinds, `maxPresses`), the page hook contract with a short `installNeverTrappedHook` example, the four failure reasons with their repair hints, and the CLI options (`npm run journeys`, `--app <name>`, exit codes, `.journeys/report.json`, `.journeys/last-pass`)
    - Describe NeverTrapped as a communication aid prototype; make no medical, legal, or certification claims
    - _Requirements: 10.5, 10.6_
  - [ ] 10.2 Add the README test and run every test in the repo
    - Test that the README mentions each required topic (format, hook, four reasons, CLI options)
    - Run `npm test --workspace packages/journeys -- --run`, then `npm test --workspace packages/scan-core -- --run`, and fix any failure
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 10.5, 9.6, 9.8_

## Notes

- No task is optional. Property tests live inside the task whose code they test.
- Every task ends with a test run before it counts as done.
- scan-core is not changed. If a new export becomes truly necessary, add a scan-core test for it (Requirement 9.7).
- Requirement 9.7 is otherwise not exercised, because no scan-core export is added.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1"] },
    { "id": 3, "tasks": ["2.2", "3.1"] },
    { "id": 4, "tasks": ["3.2", "4.1"] },
    { "id": 5, "tasks": ["4.2", "5.1"] },
    { "id": 6, "tasks": ["5.2", "6.1"] },
    { "id": 7, "tasks": ["6.2", "7.1"] },
    { "id": 8, "tasks": ["7.2", "8.1"] },
    { "id": 9, "tasks": ["8.2", "9.1"] },
    { "id": 10, "tasks": ["9.2", "10.1"] },
    { "id": 11, "tasks": ["10.2"] }
  ]
}
```

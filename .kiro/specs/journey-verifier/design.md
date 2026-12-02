# Design Document

## Overview

The journey-verifier is a switch-only robot user. It is the package
`packages/journeys`. It reads Journey files, serves an already-built static
app, drives it with timed Space keydown/keyup events through a headless
browser, and checks each expected state. On failure it writes an Autopsy built
only from evidence gathered during the run. It exits 1 on any failure so a
commit hook can block on it.

The package has two independent layers:

- **Pure logic** (no DOM, no browser, no filesystem beyond what is injected):
  Journey validation, target matching against a tree snapshot, failure-reason
  decision, Autopsy building, report shape, app-selection and ordering logic,
  exit-code logic. These are plain functions and are the targets of the
  property tests.
- **I/O shell**: the Playwright driver, the `vite preview` server process,
  `git`, and the filesystem. These are covered by example/integration tests
  with 1-3 cases each, using fakes/mocks for the pure layer's inputs.

This split is what makes almost every acceptance criterion in
`requirements.md` testable as a property: the pure layer takes a snapshot
(tree, event log, counters) as data and returns a decision, with no need to
spin up a real browser per test case.

### Page Hook contract — where it lives

`window.__neverTrapped` is **not** a scan-core export. scan-core stays
framework- and test-runner-agnostic; it already exposes everything the hook
needs (`getTree`, `getState`, `getFocusId`, `getEvents`, `setScanSpeed`) as
public `ScanEngine` methods. Adding a global-window wiring helper to
`scan-core` would mean every consumer of the engine (including apps that
never run journeys) carries test-harness code in production. That fails
YAGNI and the steering note that scan-core is finished unless a new export is
*truly* needed.

Instead, the Page Hook contract is defined and owned by `packages/journeys`:

```ts
// packages/journeys/src/pageHook.ts
export interface NeverTrappedHook {
  getTree: ScanEngine['getTree'];
  getState: ScanEngine['getState'];
  getFocusId: ScanEngine['getFocusId'];
  getEvents: ScanEngine['getEvents'];
  setScanSpeed: ScanEngine['setScanSpeed'];
  /** Optional. Returns the text most recently spoken by the app, or null if
   *  nothing has been spoken. Present only when the installer was given a
   *  `getLastSpoken` option. */
  getLastSpoken?: () => string | null;
}

export interface InstallHookOptions {
  /** The app's own accessor for its last spoken text (for example, the text
   *  last passed to speechSynthesis). Apps and fixtures that speak supply it. */
  getLastSpoken?: () => string | null;
}

declare global {
  interface Window {
    __neverTrapped?: NeverTrappedHook;
  }
}

/** Installs the hook on `window`. Call once, after the engine is created. */
export function installNeverTrappedHook(
  engine: ScanEngine,
  options: InstallHookOptions = {},
): void {
  const hook: NeverTrappedHook = {
    getTree: engine.getTree.bind(engine),
    getState: engine.getState.bind(engine),
    getFocusId: engine.getFocusId.bind(engine),
    getEvents: engine.getEvents.bind(engine),
    setScanSpeed: engine.setScanSpeed.bind(engine),
  };
  if (options.getLastSpoken) hook.getLastSpoken = options.getLastSpoken;
  window.__neverTrapped = hook;
}
```

- `getLastSpoken` is the only source of spoken text. The Runner never
  inspects audio or the speech API itself. If an Expect_Step uses `spoken`
  and the hook has no `getLastSpoken`, the Runner reads it as `null`, so the
  step fails as an ordinary unmatched expectation (it does not crash).
- `packages/journeys` exports `installNeverTrappedHook` (and the
  `NeverTrappedHook` and `InstallHookOptions` types) from its own entry point
  so apps and fixtures import it from there: `import {
  installNeverTrappedHook } from '@nevertrapped/journeys/page-hook'`.
- Each test fixture (see below) calls `installNeverTrappedHook(engine, {
  getLastSpoken })` right after `engine.start()`. Fixtures that never speak
  omit the option.

### Page State reads (DOM, read-only)

The Runner learns about the page from two sources, and nothing else:

| What | Source | How |
|---|---|---|
| Scan tree, engine state, focus, events | Page Hook | `page.evaluate` calls to `window.__neverTrapped` getters |
| Visible text (`expect.text`) | DOM | Playwright read-only query over visible elements, collecting each one's `innerText` |
| Visible test id (`expect.testId`) | DOM | Playwright locator on `[data-testid="<value>"]`, counted only if visible |
| Hidden / disabled state of a Target | DOM | Read from the element for the target id (below) |
| Spoken text (`expect.spoken`) | Page Hook | `getLastSpoken()` if present, else `null` |

Rules for DOM reads:

- **Read-only.** The Runner uses only `locator.count()`, `isVisible()`,
  `innerText()`, `getAttribute()`, and `evaluate` callbacks that do not
  mutate. It never calls `click()`, `fill()`, `focus()`, or dispatches an
  event. Keyboard input stays confined to `press()` (Property 5).
- **Visible** means Playwright's `isVisible()` is true: has layout, is not
  `visibility: hidden`, and is not `display: none`.
- **Target element lookup.** For a target id `T`, the Runner looks for an
  element matching `[data-scan-id="T"]`; if none, `[id="T"]`. `data-scan-id`
  is the convention scan-based apps and fixtures use to tag a control with
  its ScanItem id. A target given by label is first resolved to an id from
  the tree snapshot (`resolveTarget`); if the label is not in the tree, the
  Runner looks for a visible element whose trimmed text equals the label
  case-insensitively, to tell `outside-tree` from `not-found`.
- **Hidden or disabled** is true when the element has the `hidden`
  attribute, the `disabled` attribute, or `aria-disabled="true"`, or when
  `isVisible()` is false. The Runner reads this into
  `targetElementState: { hidden, disabled }` for `decideFailureReason`.
- The element read is a snapshot taken at decision time (on timeout or when
  a Select_Step starts). No state is cached between steps.

The Runner packages these reads into the pure layer's inputs:

```ts
// packages/journeys/src/runner/readPageState.ts  (I/O shell)
export interface PageReader {
  readPageState(hook: NeverTrappedHook | null): Promise<PageState>;
  findTarget(query: string): Promise<{
    exists: boolean;
    state?: { hidden: boolean; disabled: boolean };
  }>;
}
```

`PageReader` is built on a Playwright `Page` and is the only place the
Runner touches the DOM. `matchesExpectation` and `decideFailureReason`
stay pure and receive its output as data.
- Real apps (`apps/talk-board`, `apps/family-phone`) call the same helper once
  they exist. Until then the Runner's own 10-second hook-wait
  (Requirement 2.6) reports a clear "page hook not found" failure rather than
  hanging.
- No scan-core change is made. If a future requirement needs scan-core to
  expose something it does not already have, that is a separate, explicit
  scan-core export with its own scan-core test (Requirement 9.7) — not
  something to anticipate here.

## Architecture

```
packages/journeys/
  src/
    pageHook.ts          Page Hook contract + installer (used by fixtures/apps)
    loader/
      journeySchema.ts   pure validation (Req 1, 9.6)
      journeyLoader.ts    fs glob + schema + app-name-match wiring (Req 1)
    runner/
      press.ts            keydown/keyup dispatch, press counting (Req 3)
      resolveTarget.ts     id/label matching against a ScanRoot snapshot (Req 4.1)
      waitForEvent.ts      event-log polling helpers (Req 4.2-4.5, 5.6)
      decideFailureReason.ts  pure decision function (Req 5)
      readPageState.ts     read-only DOM + hook reads (PageReader) (Req 4.6, 5.3)
      expect.ts            text/testId/spoken matchers (Req 4.6-4.7)
      stepRunner.ts        runs one Journey's steps, stop-on-first-failure (Req 4.8-4.9)
      runner.ts            Playwright wiring: serves dist, opens page, drives stepRunner (Req 2, 3.1, 3.6-3.7)
    autopsy/
      repairHints.ts       the fixed 4-entry table (Req 6.7, 6.10)
      autopsyBuilder.ts     pure builder (Req 6.1-6.3, 6.8, 6.11)
      renderText.ts        JSON -> readable text (Req 6.9)
      gitDiff.ts            git wiring (Req 6.4-6.6)
    report/
      reportWriter.ts       Report_File + Last_Pass_File (Req 8)
    cli/
      selectApps.ts         pure app-selection/ordering logic (Req 7.1-7.3, 7.8)
      formatReport.ts        pure console formatting (Req 7.4-7.5)
      index.ts               CLI entry, exit codes (Req 7.6-7.7)
  test/
    fixtures/              self-contained static pages (see below)
    property/              fast-check property tests, one file per Property N
    unit/                  example tests
  README.md
  package.json
```

### Why this split

Every I/O boundary (fs, Playwright, git, process.exit) sits behind a thin
function so the decision logic underneath is a pure function of plain data:
`ScanRoot`-shaped snapshots, `ScanEvent[]` arrays, counters, and strings. This
mirrors scan-core's own `tree.ts`/`engine.ts` split and lets the property
tests reuse the same "generate a tree, generate events" style as
`packages/scan-core/test/helpers/arbitraries.ts`.

## Components and Interfaces

### Journey types

```ts
export interface Journey {
  name: string;
  app: string;
  maxPresses: number;
  steps: Step[];
}

export type Step = SelectStep | ExpectStep;
export interface SelectStep { select: string }
export interface ExpectStep {
  expect: { text: string } | { testId: string } | { spoken: string };
}
```

### Journey validation (`journeySchema.ts`)

```ts
export type FieldPath = string; // e.g. "maxPresses", "steps[2].expect"

export interface ValidationResult {
  valid: boolean;
  /** First invalid field, in a fixed check order. Present iff !valid. */
  firstInvalidField?: FieldPath;
}

export function validateJourney(value: unknown): ValidationResult;
export function validateStep(value: unknown, index: number): ValidationResult;
```

Check order (fixed, used for "first invalid field"): `name` → `app` →
`maxPresses` → `steps` (array, non-empty) → each step in order, each step's
`select`/`expect` shape.

### Loader (`journeyLoader.ts`)

```ts
export interface LoadedJourney { journey: Journey; filePath: string }
export interface LoadError { filePath: string; field: FieldPath; message: string }

export interface FileSystem {
  globJourneyFiles(appsRoot: string, app?: string): string[];
  readFile(path: string): string;
}

export function loadJourneys(
  fs: FileSystem,
  appsRoot: string,
  app?: string,
): { loaded: LoadedJourney[]; errors: LoadError[] };
```

`FileSystem` is injected so tests generate directory listings and file
contents without touching disk.

### Press dispatch (`press.ts`)

```ts
export interface PageLike {
  keyboard: { down(key: string): Promise<void>; up(key: string): Promise<void> };
}

export interface PressCounter {
  used: number;
  budget: number;
}

export class PressBudgetExceededError extends Error {}

/** One keydown + 80ms hold + keyup. Throws PressBudgetExceededError instead
 *  of dispatching if `counter.used + 1 > counter.budget`. */
export async function press(
  page: PageLike,
  switchKey: string,
  counter: PressCounter,
  clock: { wait(ms: number): Promise<void> },
): Promise<void>;
```

`press` never calls `click()`, never dispatches a pointer event, and never
touches any key other than `switchKey`. This is the single choke point the
rest of the Runner uses, so Requirements 3.2-3.5 and 5.5 reduce to properties
about this one function.

### Target resolution (`resolveTarget.ts`)

```ts
export interface TreeSnapshot {
  groups: { id: string; items: { id: string; label: string }[] }[];
}

export type ResolvedTarget =
  | { kind: 'in-tree'; groupId: string; itemId: string }
  | { kind: 'outside-tree' } // exists on the page, not in any group
  | { kind: 'not-found' };   // no element with this id/label anywhere

export function resolveTarget(
  snapshot: TreeSnapshot,
  pageHasElement: (query: string) => boolean,
  query: string,
): ResolvedTarget;
```

Matching: exact id match first; otherwise label match after `trim()` and
case-insensitive compare, per the requirements' Assumptions section.

### Failure reason decision (`decideFailureReason.ts`)

This single pure function is the target for Requirement 5 as a whole
(5.1/5.2 merged — see Correctness Properties).

```ts
export type FailureReason =
  | 'not in any scan group'
  | 'hidden or disabled'
  | 'focus lost / no route back'
  | 'press budget exceeded';

export interface DecisionInput {
  resolved: ResolvedTarget;
  /** From `PageReader.findTarget`: DOM state of the element for the target
   *  id (`data-scan-id`, else `id`). Absent when no element exists. */
  targetElementState?: { hidden: boolean; disabled: boolean };
  hasRouteHome: boolean;
  pressesUsed: number;
  pressBudget: number;
  aboutToPress: boolean;
}

/** Always returns exactly one reason, checked in the fixed order of
 *  Requirement 5 criteria 1-4, with the budget check (5.5) taking priority
 *  when `aboutToPress` would exceed the budget. */
export function decideFailureReason(input: DecisionInput): FailureReason;
```

### Expectation matching (`expect.ts`)

```ts
export type ExpectKind = 'text' | 'testId' | 'spoken';

/** Plain data built by `PageReader.readPageState`. visibleText and
 *  visibleTestIds come from read-only DOM queries; lastSpoken comes from the
 *  hook's optional `getLastSpoken()` (null when absent or nothing spoken). */
export interface PageState {
  visibleText: string[];
  visibleTestIds: Record<string, true>;
  lastSpoken: string | null;
}

export function matchesExpectation(
  state: PageState,
  expectation: { kind: ExpectKind; value: string },
): boolean;
```

### Step runner (`stepRunner.ts`)

```ts
export type StepResult =
  | { status: 'passed' }
  | { status: 'failed'; reason?: FailureReason; expected?: { kind: ExpectKind; value: string } }
  | { status: 'not-run' };

export interface StepRunnerDeps {
  runSelectStep(step: SelectStep): Promise<StepResult>;
  runExpectStep(step: ExpectStep): Promise<StepResult>;
}

/** Runs steps in order. Stops at the first failure; every later step is
 *  recorded 'not-run'. */
export async function runSteps(
  steps: Step[],
  deps: StepRunnerDeps,
): Promise<StepResult[]>;
```

### Runner (`runner.ts`)

Wires Playwright + `vite preview` around `stepRunner`:

```ts
export interface RunnerOptions { distDir: string; appName: string; port?: number }

export interface JourneyRunResult {
  journey: Journey;
  stepResults: StepResult[];
  pressesUsed: number;
  autopsy?: Autopsy;
}

export async function runJourney(
  opts: RunnerOptions,
  journey: Journey,
): Promise<JourneyRunResult>;
```

Responsibilities mapped to requirements: start/stop `vite preview` (2.1,
2.5), report missing `dist` (2.2) without starting a browser, open headless
Chromium per Journey with a fresh page (2.3, 3.6), wait up to 10s for
`window.__neverTrapped` (2.6), set Test Scan Speed through the hook (3.1),
send one resume press if the engine starts Paused (3.7, counted in
Presses_Used through the same `press()` as every other press), and translate
timeouts on the event log (3x Test Scan Speed, Req 5.6) into a call to
`decideFailureReason` using a fresh snapshot — the same function 5.1-5.4 use,
so there is nothing new to test for 5.6 beyond one wiring example.

### Autopsy (`autopsyBuilder.ts`, `renderText.ts`, `repairHints.ts`, `gitDiff.ts`)

```ts
export const REPAIR_HINTS: Readonly<Record<FailureReason, string>> = {
  'not in any scan group': '...',
  'hidden or disabled': '...',
  'focus lost / no route back': '...',
  'press budget exceeded': '...',
};

export interface Autopsy {
  journeyName: string;
  app: string;
  stepIndex: number;
  step: Step;
  screenId?: string;
  lastHighlightedGroupId?: string;
  lastHighlightedItemId?: string;
  // Select_Step failures only:
  target?: string;
  failureReason?: FailureReason;
  pressesUsed?: number;
  pressBudget?: number;
  repairHint?: string;
  // Expect_Step failures only:
  expectedValue?: string;
  expectedKind?: ExpectKind;
  // Always present when known:
  changedFiles?: string[];
  changedFilesNote?: string; // "no earlier passing run recorded" | "cannot compare"
}

export interface AutopsyObservations {
  journeyName: string; app: string; stepIndex: number; step: Step;
  screenId?: string; lastHighlightedGroupId?: string; lastHighlightedItemId?: string;
  selectFailure?: { target: string; reason: FailureReason; pressesUsed: number; pressBudget: number };
  expectFailure?: { value: string; kind: ExpectKind };
  changedFiles?: string[] | { note: string };
}

/** Builds the Autopsy from only observed facts. Any field whose source datum
 *  is undefined is omitted (Req 6.11). Adds the repair hint automatically
 *  for selectFailure, never for expectFailure (Req 6.8). */
export function buildAutopsy(obs: AutopsyObservations): Autopsy;

export function renderAutopsyText(autopsy: Autopsy): string;

export interface GitLike {
  currentCommit(): string | null;
  diffNameOnly(sinceCommit: string): string[] | 'commit-not-found';
}

export function getChangedFiles(
  git: GitLike,
  lastPassFile: { exists: boolean; commit?: string },
): string[] | { note: string };
```

### Report and last-pass (`reportWriter.ts`)

```ts
export interface RunReport {
  startedAt: string;
  endedAt: string;
  journeys: JourneyRunResult[];
}

export interface ReportFs {
  ensureDir(path: string): void;
  writeFile(path: string, content: string): void;
  readLastPassCommit(): string | null;
}

export function writeReport(fs: ReportFs, reportPath: string, report: RunReport): void;

/** Writes the commit hash to Last_Pass_File iff every journey in `report`
 *  passed AND the run covered every app (not limited by --app). Otherwise
 *  leaves the file untouched. */
export function updateLastPass(
  fs: ReportFs,
  lastPassPath: string,
  report: RunReport,
  opts: { ranAllApps: boolean; currentCommit: string | null },
): void;
```

### CLI (`selectApps.ts`, `formatReport.ts`, `index.ts`)

```ts
export interface AppDirs { listAppsWithJourneysFolder(): string[] }

export function selectApps(
  dirs: AppDirs,
  requestedApp?: string,
): { apps: string[] } | { error: 'unknown-app'; requested: string; known: string[] };

export function orderJourneyFiles(filePaths: string[]): string[]; // lexicographic by file name

export function formatJourneyResult(result: JourneyRunResult): string;

export function exitCode(report: RunReport): 0 | 1;
```

`index.ts` composes these with `process.argv`, `process.exit`, and the real
filesystem/git/Playwright adapters. It is the one file with no pure-function
test target of its own; it is covered by a couple of CLI-level
example/integration tests (help text, `--app unknown-app`, exit code
end-to-end against a fixture).

## Data Models

```
Journey { name, app, maxPresses, steps[] }
Step = SelectStep { select } | ExpectStep { expect: { text | testId | spoken } }
StepResult = Passed | Failed { reason?, expected? } | NotRun
FailureReason = one of 4 fixed strings
Autopsy: see above, optional-field struct
RunReport { startedAt, endedAt, journeys: JourneyRunResult[] }
JourneyRunResult { journey, stepResults[], pressesUsed, autopsy? }
```

All cross-module data is plain JSON-serializable objects. No class instances
cross the pure/IO boundary except the injected adapters (`PageLike`,
`FileSystem`, `GitLike`, `ReportFs`, `AppDirs`), which are themselves
interfaces so tests supply fakes.

## Error Handling

- Invalid Journey file → `LoadError` with file path + first invalid field
  (Req 1.4); CLI exits 1 before any browser opens (checked by asserting the
  Playwright launcher mock is never called).
- Missing `dist` folder → Runner returns a result for every Journey of that
  app with a fixed "app not built" failure, no browser opened for that app.
- Page Hook missing after 10s → Journey fails with a fixed message; other
  Journeys/apps still run.
- Any Playwright/process error inside a single Journey is caught at the
  `runJourney` boundary and turned into a failed `JourneyRunResult` so one
  bad Journey never aborts the whole CLI run.
- `git` unavailable or no commits → `getChangedFiles`/`updateLastPass` treat
  this as "skip, note it", never throw.
- **No apps exist yet.** Until `apps/*/journeys` exists, `selectApps` returns
  `{ apps: [] }` when no `--app` is given. The CLI treats this the same as
  Requirement 1.6 ("no journeys found") but at the whole-run level: it prints
  a clear message ("no apps with a journeys folder were found under
  apps/") and exits 1. This is not a crash and not a false "all passed"; the
  package's own test suite never depends on `apps/` existing because it runs
  entirely against `packages/journeys/test/fixtures` (below).

## Test Fixtures

Fixtures are small, self-contained static pages under
`packages/journeys/test/fixtures/<name>/`, each a plain HTML + TS/JS page
(built with the same `vite build` the real apps will use) that:

1. Builds a tiny `ScanRoot` directly with `@nevertrapped/scan-core`.
2. Calls `installNeverTrappedHook(engine, { getLastSpoken })` from
   `packages/journeys` after `engine.start()` (`getLastSpoken` only where the
   fixture speaks).
3. Needs nothing from `apps/` — each fixture has its own `index.html` and
   entry script, served by `vite preview` (or an equivalent static server
   with the same contract: serve a built `dist` folder over HTTP) pointed at
   the fixture's own `dist`.

Fixture set (mapped to Requirement 9):

| Fixture | Shape | Expected result |
|---|---|---|
| `clean-pass` | One group, one real item, Back, Home, Pause | Journey passes, Presses_Used ≤ budget (9.3) |
| `dialog-trap` | A dialog with no Back/Home item | `focus lost / no route back` (9.1) |
| `outside-group` | A clickable element not registered as a ScanItem | `not in any scan group` (9.2) |
| `budget-too-low` | Target reachable only after more presses than a test Journey's `maxPresses` | `press budget exceeded` (9.4) |
| `hidden-target` | Target item whose element (`data-scan-id`) is `hidden`/`disabled` after load | `hidden or disabled` (9.5) |
| `paused-start` | Engine is paused right after `engine.start()` (paused setting on at load). One group, one item, Back, Home. The item's select shows a `data-testid` message. | Journey passes; the first press resumes scanning and is counted in Presses_Used (3.7) |
| `speaks` | One item that sets a spoken phrase, exposed through `getLastSpoken` | An `expect.spoken` step passes; the same step fails when the phrase differs (4.6) |

The `paused-start` fixture is real, not a fake: it builds the engine with
scanning paused and installs the hook as usual. Its test also checks the
event log shows no `highlight` event before the first press, so the test
proves the engine really was paused and that the Runner pressed to resume.

Each fixture ships its own tiny Journey file under
`test/fixtures/<name>/journeys/<name>.json` used only by the package's own
tests — these are not `apps/` journeys and are never picked up by the real
CLI glob (`apps/<app>/journeys/*.json`).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all
valid executions of a system — a formal statement about what the system
should do. Properties bridge human-readable specifications and
machine-verifiable correctness guarantees.*

### Property 1: Journey validation matches the field rules exactly

For any generated value, `validateJourney` reports valid if and only if
`name` is a non-empty string, `app` is a string, `maxPresses` is an integer
greater than 0, and `steps` is a non-empty array of valid Steps; when
invalid, `firstInvalidField` names the first field that fails in the fixed
check order (`name`, `app`, `maxPresses`, `steps`).

**Validates: Requirements 1.2, 1.4**

### Property 2: Step validation matches the shape rules exactly

For any generated value, `validateStep` reports valid if and only if the
value is an object with exactly one key, and that key is either `select`
with a non-empty string value, or `expect` with an object holding exactly
one of `text`, `testId`, `spoken` as a non-empty string.

**Validates: Requirements 1.3**

### Property 3: App-name mismatch is always flagged

For any folder name and any Journey `app` field, the loader flags a mismatch
if and only if the two strings differ.

**Validates: Requirements 1.5**

### Property 4: File selection follows the glob exactly

For any generated directory listing of app folders (with and without a
`journeys` subfolder, with and without `.json` files inside it), the set of
files the loader reads equals exactly the `.json` files under each selected
app's `journeys` folder.

**Validates: Requirements 1.1**

### Property 5: Press dispatch only ever sends the switch key, never a click

For any number of presses N performed through `press()`, the page receives
exactly N keydown events and N keyup events, all for the configured switch
key, each keyup following its keydown by the 80ms hold, in strict
keydown/keyup/keydown/keyup order, and the page receives no `click()` call,
no `dispatchEvent` call on a page element, and no event for any other key.

**Validates: Requirements 3.2, 3.3, 3.4**

### Property 6: Every dispatched press increases Presses_Used by exactly one

For any starting `PressCounter` and any sequence of N presses that each stay
within budget, `used` after the sequence equals `used` before plus N; for any
press that would make `used` exceed `budget`, `press()` throws
`PressBudgetExceededError` before dispatching any keyboard event and `used`
is unchanged.

**Validates: Requirements 3.5, 5.5**

### Property 7: Target resolution finds an item by id or by label regardless of case or spacing

For any generated tree snapshot and any item inside it, resolving by that
item's exact id returns that item, and resolving by its label with arbitrary
surrounding whitespace and any letter-case variant also returns that same
item.

**Validates: Requirements 4.1**

### Property 8: Select-step sequencing presses exactly once per highlight stage, or once immediately if already highlighted

For any generated sequence of highlight/activate events on a target's group
and item, the select-step routine presses the switch key exactly once after
observing the group's highlight, exactly once more after observing the
item's highlight, and waits for the item's activate event before the step is
marked passed; when the item is already the current highlight at the start
of the step, the routine presses once immediately without waiting for a
duplicate highlight event.

**Validates: Requirements 4.2, 4.3, 4.4, 4.5**

### Property 9: Expectation matching is exact per kind

For any generated page state and any expected `text`, `testId`, or `spoken`
value, `matchesExpectation` returns true if and only if that value appears
in the page state's corresponding source (visible text list, visible testId
set, or last-spoken string).

**Validates: Requirements 4.6**

### Property 10: Step execution stops at the first failure and marks the rest not-run

For any list of steps and any designated outcome for each step up to and
including a first failing index (or no failure at all), `runSteps` records
every step before that index as passed, records that index as failed, and
records every step after it as not-run, never invoking the step logic for
steps after the first failure.

**Validates: Requirements 4.8, 4.9**

### Property 11: Failure reason decision is total, exclusive, and matches the evidence

For any `DecisionInput`, `decideFailureReason` returns exactly one of the
four fixed reasons, and: it returns `not in any scan group` whenever the
target resolves as `not-found` or `outside-tree`; it returns
`hidden or disabled` whenever the target resolves `in-tree` and its element
state is hidden or disabled; it returns `focus lost / no route back`
whenever `hasRouteHome` is false; and it returns `press budget exceeded`
whenever `aboutToPress` is true and `pressesUsed + 1 > pressBudget`,
regardless of the other fields.

**Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5, 5.7**

### Property 12: Autopsy contains exactly the fields observed, shaped by step kind

For any `AutopsyObservations`, the built `Autopsy` contains the journey name,
app, step index, and step content unconditionally; contains `target`,
`failureReason`, `pressesUsed`, `pressBudget`, and `repairHint` if and only
if `selectFailure` was given, with `repairHint` equal to the table entry for
that reason; contains `expectedValue` and `expectedKind` if and only if
`expectFailure` was given; and never contains `failureReason` or
`repairHint` when `expectFailure` was given. Every optional field whose
source observation is absent is omitted from the result entirely.

**Validates: Requirements 6.1, 6.2, 6.3, 6.7, 6.8, 6.11**

### Property 13: Changed-files lookup reflects the Last_Pass_File state

For any combination of (Last_Pass_File exists or not, recorded commit found
by git or not, list of changed files from git), `getChangedFiles` returns the
exact file list when the file exists and its commit is found; returns a
"no earlier passing run recorded" note with no files when the file does not
exist; and returns a "cannot compare" note with no files when the file
exists but its commit is not found.

**Validates: Requirements 6.4, 6.5, 6.6**

### Property 14: JSON and text Autopsy renderings carry the same facts

For any built `Autopsy`, every field present in the JSON form appears,
rendered as readable text, somewhere in the output of `renderAutopsyText`.

**Validates: Requirements 6.9**

### Property 15: App selection is exactly "has a journeys folder", optionally filtered by name

For any generated set of app folder names where each either does or does not
contain a `journeys` folder, `selectApps` with no requested app returns
exactly the names that do; `selectApps` with a requested app that is among
the known (has-journeys-folder) names returns exactly that one name; and
`selectApps` with a requested app that is not among the known names returns
the `unknown-app` error naming the request and listing exactly the known
names.

**Validates: Requirements 7.1, 7.2, 7.3**

### Property 16: Journey file ordering is lexicographic by file name

For any generated list of Journey file names, `orderJourneyFiles` returns
them sorted by file name using ordinary lexicographic string order.

**Validates: Requirements 7.8**

### Property 17: Exit code reflects overall pass/fail

For any `RunReport` whose journeys each have a generated pass/fail step
vector, `exitCode` returns 1 if any journey contains a failed step and 0 if
every journey's steps all passed.

**Validates: Requirements 7.6, 7.7**

### Property 18: Printed report always names the journey, marks every step, and includes the Autopsy text on failure

For any `JourneyRunResult`, `formatJourneyResult`'s output contains the
journey's name, one pass/fail/not-run mark per step matching `stepResults`
in order, the Presses_Used and Press_Budget numbers, and — if and only if
the journey has a failed step — the full readable text of its Autopsy.

**Validates: Requirements 7.4, 7.5**

### Property 19: Report round-trips every run's facts and fully replaces the prior report

For any two successive `RunReport` values written with `writeReport` to the
same path, reading the file back after the second write parses to a report
whose start time, end time, and per-journey/per-step/per-autopsy content
equal exactly the second report's — none of the first report's data remains.

**Validates: Requirements 8.1, 8.2**

### Property 20: Last-pass commit is written exactly when the run fully passed and covered every app

For any `RunReport` and any `(ranAllApps, currentCommit)` pair,
`updateLastPass` writes `currentCommit` to the Last_Pass_File if and only if
every journey in the report passed every step and `ranAllApps` is true;
otherwise the file is left unchanged.

**Validates: Requirements 8.3, 8.4, 8.5**

## Testing Strategy

**Property tests** (`test/property/`, fast-check, ≥100 iterations each,
mirroring the file-per-property convention already used in
`packages/scan-core/test/property/`): Properties 1-20 above, each tagged
`Feature: journey-verifier, Property N: <text>`. All target the pure
functions listed in Components and Interfaces; none require a live browser
or network, so they run fast and deterministically. Trees, event logs, and
page states are generated with helpers analogous to
`packages/scan-core/test/helpers/arbitraries.ts`.

**Unit/example tests** (`test/unit/`):
- Missing `dist` folder report (Req 2.2); Page Hook timeout, both expired and
  just-in-time (Req 2.6); scan speed set via hook at journey start (Req 3.1);
  fresh page per journey / no state leaked between journeys (Req 3.6);
  Expect_Step 3-second timeout boundary (Req 4.7); Repair_Hint_Table has
  exactly the 4 fixed entries (Req 6.10); `.journeys` folder auto-create (Req
  8.7); non-git working folder note (Req 8.6); `--app unknown` CLI message
  (Req 7.3, as a thin end-to-end check on top of Property 15); no app folders
  at all → clear "no apps with a journeys folder" message and exit 1 (ties to
  the "apps/ has no apps yet" error-handling case above); README content
  checklist (Req 10.5).
- Build-output-unchanged check (Req 2.4): hash `dist` before and after one
  fixture run, assert equality.
- `npm run journeys` wiring (Req 10.2) and package metadata (Req 10.1,
  10.3-10.4): structural checks, not logic tests.

**Integration tests** (`test/unit/`, against the fixtures in
`packages/journeys/test/fixtures/`, run through the real Runner +
Playwright + a static server): one test per fixture in the table above,
asserting the exact pass/fail outcome and, for failures, the exact
`FailureReason`. Two cover the new read paths: `paused-start` asserts
Requirement 3.7 (exactly one extra resume press, counted in Presses_Used, no
`highlight` event before it), and `speaks` asserts `getLastSpoken` feeds
`expect.spoken`. A small unit test also checks that `PageReader` uses only
read-only Playwright calls (a fake `Page` that throws on `click`, `fill`,
`focus`, and `dispatchEvent`). These are the only tests that open a real headless browser;
everything else is covered by the properties above against fakes, keeping
the suite fast.

## Review Changes

These decisions were made in review, after the first design. The code is the
source of truth for each.

### Failure reason precedence

`FAILURE_PRECEDENCE` in `src/runner/decideFailureReason.ts` replaces the
earlier order. The first matching row wins. Faults in the screen rank above
the press budget, because fixing the screen is the real repair.

| Rank | Condition | Reason |
|---|---|---|
| 1 | Target not in the current tree, and the screen has no route home | focus lost / no route back |
| 2 | Target not in the current tree | not in any scan group |
| 3 | Target in the tree but hidden or disabled | hidden or disabled |
| 4 | The screen has no route home | focus lost / no route back |
| 5 | The next press would exceed `maxPresses` | press budget exceeded |
| 6 | Otherwise (the highlight stalled before reaching a usable target) | focus lost / no route back |

Rank 1 sits above "not in any scan group" so that a trap dialog (Requirement
9.1) reports "no route back" even though the target is still on the page.
All 90 combinations are tested in `test/unit/failurePrecedence.test.ts`.

### Other changes

- `press()` always sends keyup in a `finally` block, retries a failed keyup
  once, and counts one press per sent keydown.
- The runner takes `timing: { scanSpeedMs, highlightTimeoutMs, expectTimeoutMs, hookTimeoutMs }`.
  Integration tests use short timeouts; one smoke test uses the defaults.
  scan-core clamps the scan speed to 600-3000 ms, so 600 ms is the shortest speed.
- A dedicated `speaks` fixture covers spoken expectations.
- The autopsy text has one labeled line per field. Values with quotes, line
  breaks or other control characters are written as JSON strings.
- Changed files include new untracked files (`git ls-files --others --exclude-standard`),
  merged with `git diff --name-only`, sorted, with no duplicates.
- scan-core gained one export, `ScanEngine.isDialogOpen()`, with its own test
  (Requirement 9.7). The runner uses it to tell a real dialog (Back closes
  it) from a screen swapped in with `setTree`.
- The CLI takes `--apps-dir <path>`. A run with it never updates `last-pass`.

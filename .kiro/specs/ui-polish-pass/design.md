# Design Document

## Overview

This is a visual polish pass over Talk Board (`apps/talk-board`) and Family
Phone (`apps/family-phone`), plus a fix to the Kiro ghost-user-check hook so it
builds before it runs journeys. Both apps already follow the same shape: a
`ScreenShell` that renders a scrollable content area above (Talk Board) or a
fixed bar below (Family Phone) a `SwitchArea`, a per-screen `ScanTreeSpec`
built from the real DOM (`data-scan-group` / `data-scan-id`), and one
`@nevertrapped/scan-core` `ScanEngine` per app. `packages/scan-core` owns the
scan state machine, the `A11yManager` (highlight overlay, live region,
`prefers-reduced-motion`), and the contrast math (`contrastRatio`,
`effectiveBackground`, `pickOutlineColor`) in `src/a11y.ts`.

The polish pass adds one new workspace package, `packages/ui-theme`, that both
apps consume for their CSS tokens and shared text. It otherwise edits existing
files in place — `theme.css` / `styles.css`, `App.tsx`, `ScreenShell.tsx`,
`SwitchArea.tsx`, `ScanGroupView.tsx` — rather than restructuring the apps. No
existing component is renamed, no existing `data-scan-id`, `data-testid`,
`ScanTreeSpec` shape, or journey step changes. New Playwright visual testing is
added at the root as `packages/visual-check` plus a `test:visual` npm script,
run separately from `npm test` and the Commit_Gate.

### Constraints carried over unweakened

Reading the existing tests pins down several concrete facts this design must
preserve exactly, not just "in spirit":

- `SwitchArea` text: Talk Board shows `"Press SPACE to start"` on the Start
  screen and `"Tap here"` everywhere else (`components.test.tsx`,
  `screens.test.tsx`, `wording.test.tsx`, `settingsUi.test.tsx`). Family Phone
  shows `START_TEXT = 'Press SPACE to start'` on Start and `"Tap here"`
  elsewhere (`app.test.tsx`, `switchArea.test.tsx`).
- `"Scanning is paused. Press to start again."` is asserted verbatim in three
  Talk Board test files.
- `SENTENCE_PLACEHOLDER = 'Your sentence will show here'` is asserted verbatim
  and is also exported from `src/data/text.ts` and `src/components/SentenceBar.tsx`
  (two copies of the same string today).
- `"communication aid prototype"` (lower case, inside a sentence) is asserted
  in `wording.test.tsx`; Family Phone's own `"...is a communication aid
  prototype."` line is in `App.tsx` but not yet covered by an equivalent
  wording test.
- `DEVELOPER_TERMS` / `CLAIM_TERMS` in `apps/talk-board/test/wordingKit.tsx`
  must still find zero matches anywhere in rendered text, including inside any
  new shared "how it works" text, theme CSS-driven aria-labels, and icons'
  `aria-label`/`title` attributes.
- CSS custom property names already in use —
  `--bg`, `--text`, `--item-bg`, `--item-border`, `--outline`,
  `--outline-width`, `--switch-bg`, `--switch-text`, `--base-size`,
  `--item-min-size`, `--switch-area-height` (Talk Board) and the equivalent
  Family Phone set plus `--caption-bg`, `--caption-size`, `--emergency-size` —
  are read directly by `layout.test.tsx`, `styles.test.ts`, and every
  `p0*-*.property.test.tsx` file via regex against the raw CSS text. The design
  keeps every one of these names and either keeps their value or only
  **loosens** the assertions already made about them (for example raising a
  minimum, never lowering one). The new `--accent` and `--highlight` tokens
  from Requirement 1 are additive.
- `ScanGroupView`'s rendered shape (`[data-scan-group]` wrapping buttons/links
  with `data-scan-id="group/item"`) is relied on by `resolveTarget.ts` (the
  journey runner) and by `layout.test.tsx`'s Property 13. Icons must be added
  *inside* the existing button, not by changing the element type or the
  `data-scan-id` attribute.
- `packages/journeys`' `labelOf()` (in `pageScripts.ts`, duplicated inline in
  three script blocks) reads `aria-label` first, then `textContent`. Any emoji
  or icon markup placed before the label text becomes part of `textContent`
  unless the icon is marked `aria-hidden="true"` — the design must mark icons
  `aria-hidden` so journeys keep matching on the plain phrase text (for
  example `"I am thirsty"`, not `"🥤 I am thirsty"`).
- `A11yManager.highlight()` calls `target.element.focus({ preventScroll: true
  })` and repositions a `position: fixed` overlay with
  `data-scan-highlight`. The existing `transition` string
  (`'top 120ms, left 120ms, width 120ms, height 120ms'`, or `'none'` under
  reduced motion) must stay for that purpose; only the *item's own* transform
  (`scale(1.04)`) is new, applied by CSS on `[data-scan-highlight]` or on the
  focused scan item itself, not by replacing the overlay's transition logic.
- `App.tsx` in both apps already calls `el.scrollIntoView({ block: 'nearest'
  })` on every `'highlight'` event (Talk Board) — Family Phone currently has
  no such call. Requirement 4 asks for `behavior: 'smooth'` too (except under
  reduced motion). This is a small, additive change to an existing call site,
  not a new mechanism.
- `scripts/test/ghostUserCheck.test.ts` and `scripts/test/journey-gate.test.ts`
  already stub `npm` on `PATH` and assert on an append-only log file plus exit
  codes; Requirement 13's new ordering/build-failure behavior for
  Ghost_User_Check is added as more cases in that same harness, not a new
  mechanism.

## Architecture

```
packages/
  ui-theme/                 new: tokens, shared text, optional React primitives
    src/
      tokens.css            --background --surface --text --muted --accent --highlight (light + dark)
      contrast.ts            re-exports scan-core's contrastRatio for the theme's own tests
      text.ts                HOW_IT_WORKS_LINE (single source for Requirement 9)
      Tile.tsx (optional)    thin wrapper apps MAY use; apps may also just add classes
    test/
      tokens.contrast.test.ts   Property: every named pair meets its required ratio
  visual-check/              new: Playwright visual walk (Requirement 11)
    src/
      run.ts                 builds + serves each app, walks one Scan_Cycle, asserts
    playwright.config.ts
apps/talk-board/src/
  theme.css                  @import "@nevertrapped/ui-theme/tokens.css"; existing rules kept,
                              values switched from literals to var(--accent) etc. where named
  data/text.ts                adds HOW_IT_WORKS_LINE re-export from ui-theme
  data/phrases.ts              PhraseGroup gets an optional `icon` field (emoji or inline SVG string)
  components/ScanGroupView.tsx keeps data-scan-id/data-scan-group; item gets an optional
                                aria-hidden icon span before the label text
  components/SwitchArea.tsx     text becomes key-aware ("Tap here or press SPACE"/"...ENTER"),
                                adds a pressed-flash class toggled on press
  App.tsx                       scrollIntoView gains behavior; Home gets How_It_Works_Line
apps/family-phone/src/          same shape of changes: styles.css imports ui-theme tokens,
  ...                           SwitchArea becomes key-aware + flash, App.tsx adds scrollIntoView
                                 with behavior, Home gets How_It_Works_Line
scripts/lib/runBuildStep.mjs    new: the one shared Build_Step, used by both scripts below
scripts/journey-gate.mjs        imports runBuildStep instead of calling `npm run build` itself
scripts/hooks/ghost-user-check.mjs  imports runBuildStep, runs it before `npm run journeys`
```

Nothing above removes a file or a public export; `ui-theme` and `visual-check`
are pure additions to the npm workspaces list, and the two existing scripts
gain one shared import each.

### Why a new `ui-theme` package instead of per-app CSS

Requirement 1.9/1.10 explicitly names `packages/ui-theme` and asks for shared
React primitives "where provided" — i.e. the package may be CSS-only. Given
how much of the existing test suite reads each app's own `theme.css` /
`styles.css` by file path (`readThemeCss()`, `styles.test.ts`, every
`p0*.property.test.tsx` in Family Phone), moving the *values* wholesale into
`ui-theme` and leaving the apps with empty rule bodies would break every one
of those tests for no behavioural gain. Instead:

- `ui-theme` owns the **token values** (the six `Palette_Tokens` plus the
  contrast-math re-export and the shared text), shipped as a small CSS file of
  custom properties and a `text.ts` module.
- Each app's own `theme.css` / `styles.css` keeps every existing selector and
  rule body (so `layout.test.tsx`, `styles.test.ts`, and the `p0*` property
  files keep reading real, unchanged rules) but imports
  `@nevertrapped/ui-theme/tokens.css` at the top and swaps literal colour
  values for `var(--accent)` / `var(--highlight)` / etc. where this design
  calls for the new tokens.
- Vite inlines `@import` at build time (`cssCodeSplit` default), so Requirement
  1.11 ("built dist includes the styles, no remote request") holds without
  extra config.

This keeps every existing CSS-reading test passing unchanged while giving both
apps one real shared source for the palette, satisfying 1.1–1.4 and 1.9–1.11.

### Scan engine and `A11yManager`: no change to the contract

`ScanEngine`, `ScanTreeSpec`, `A11yManager.highlight()/reposition()`, and the
six one-switch invariants in `packages/scan-core` are unchanged. The polish
pass only:

1. Adds a CSS rule, scoped to `[data-scan-highlight]` or to a focused scan
   item, that applies `transform: scale(1.04)` unless
   `prefers-reduced-motion: reduce` (`A11yManager.prefersReducedMotion()`
   already exists and already suppresses the position *transition*; the new
   rule reads the same media feature independently in CSS, which is how the
   existing `--outline` dark-mode swap already works, so no JS change is
   required for 3.4/3.5).
2. Extends each app's own `'highlight'` event handler (in `App.tsx`, not in
   scan-core) to call `scrollIntoView` with `behavior` computed from
   `window.matchMedia('(prefers-reduced-motion: reduce)').matches` — exactly
   the same media query `A11yManager` already uses, applied at the call site
   each app already owns, so Requirement 4's apparent cross-cutting behaviour
   is really two one-line edits (Talk Board already has a call to extend;
   Family Phone needs the call added to its own `'highlight'` handler, which
   does not exist yet — see Family Phone App.tsx changes below).

No change reaches `scan-core`'s public types, so the six invariants'
property tests (`packages/scan-core/test/property/p1..p8`) run unmodified.

## Components and interfaces

### `packages/ui-theme`

```ts
// src/text.ts
export const HOW_IT_WORKS_LINE =
  'A highlight moves by itself. Press once to pick a group, again to pick a word.';
```
```ts
// src/contrast.ts — re-exports, does not duplicate, scan-core's math
export { contrastRatio, parseColor } from '@nevertrapped/scan-core/a11y';
```
`packages/scan-core` already exports `parseColor`/`contrastRatio` as named
exports of `src/a11y.ts`; `ui-theme`'s own token test imports them directly
rather than re-implementing WCAG contrast math a third time (Talk Board's
`layout.test.tsx` already has its own copy for its own reasons — that stays,
since it is testing the *rendered* app, not the token source).

```css
/* src/tokens.css */
:root {
  --background: #ffffff;
  --surface: #f1f1f1;
  --text: #000000;
  --muted: #5a5a5a;
  --accent: #00306e;
  --highlight: #000000; /* dark-mode highlight TEXT; paired with --highlight-bg below */
  --highlight-bg: #ffd400; /* light-mode item highlight fill (Requirement 3.2) */
}
@media (prefers-color-scheme: dark) {
  :root {
    --background: #000000;
    --surface: #1c1c1c;
    --text: #ffffff;
    --muted: #b8b8b8;
    --accent: #ffd54a;
    --highlight: #000000;
    --highlight-bg: #ffe066; /* chosen so contrast(--highlight, --highlight-bg) >= 7:1, see Property */
  }
}
```
Each app's `theme.css`/`styles.css` keeps its own `--bg`, `--text`, etc. names
(required by existing tests) and either defines them as `var(--background)` /
`var(--accent)` or keeps a literal value equal to the token — whichever keeps
every existing regex-based test passing. Where Requirement 3 asks for a literal
light-mode fill of `#FFD400`, the app CSS uses that literal (matching
`--highlight-bg` above) rather than introducing a mismatch between the design
token and the acceptance criterion's exact value.

### Icons on phrase tiles (Talk Board, Requirement 2.4–2.5)

```ts
// apps/talk-board/src/data/phrases.ts
export interface PhraseGroup {
  id: string;
  label: string;
  icon: string; // emoji, e.g. "🥤"; one per group, never per phrase
  phrases: string[];
}
```
```tsx
// ScanGroupView.tsx item rendering (unchanged signature, additive render)
<button type="button" className="scan-item" data-scan-id={`${id}/${item.id}`} onClick={item.onSelect}>
  {icon ? <span className="item-icon" aria-hidden="true">{icon}</span> : null}
  {item.label}
</button>
```
`ScanGroupViewProps`/`ScanItemView` gains an optional `icon?: string` on the
group (not the item, since Requirement 2.4 is "one icon per phrase group"),
passed down from `App.tsx`'s `PHRASE_GROUPS.map(...)` the same way `label` is
today. `aria-hidden="true"` keeps `labelOf()` (journeys) and
`button.textContent` (RTL's `getByText`/`toHaveTextContent`) reading only the
visible phrase text, so `components.test.tsx`, `screens.test.tsx`, and every
journey's `{ "select": "I am thirsty" }` step keep matching unchanged.

### Switch bar: key-aware label and pointer parity (Requirements 6, 7)

Both apps' `SwitchArea` currently hard-code `"Tap here"` / `"Press SPACE to
start"` (Talk Board) and `"Tap here"` / `START_TEXT` (Family Phone). The
design makes the label a function of the resolved `SwitchKey`/`switchKey`
prop already threaded through both apps' state (`settingsStore.ts` in each
app) and of whether scanning is user-paused:

```ts
// shared shape (duplicated per app like the rest of SwitchArea, not newly
// factored into ui-theme, since it must read each app's own SwitchKey union)
export function switchKeyName(key: ' ' | 'Enter'): string {
  return key === ' ' ? 'SPACE' : 'ENTER';
}
export function barLabel(key: ' ' | 'Enter', paused: boolean): string {
  if (paused) return 'Scanning is paused. Press to start again.';
  return `Tap here or press ${switchKeyName(key)}`;
}
export function startLabel(key: ' ' | 'Enter'): string {
  return `Press ${switchKeyName(key)} or tap here to start`;
}
```

This changes the literal `"Tap here"` / `"Press SPACE to start"` strings that
`components.test.tsx`, `screens.test.tsx`, `settingsUi.test.tsx`,
`wording.test.tsx` (Talk Board) and `app.test.tsx`, `switchArea.test.tsx`
(Family Phone) assert on verbatim. **These are exactly the "existing test
asserts on old labels/text" cases the task calls out** — handled as follows
(see "Keeping old-label tests green" below): update each assertion to the new
wording in the same commit that changes the component, using
`toMatch`/`toContain` against the new exact strings rather than deleting or
loosening any assertion. Every test keeps checking a precise, specified
string; only the string itself changes to match the new (also precisely
specified, in Requirements 6.2/6.3/7.3/7.4) wording. No assertion becomes
"contains some text" or is removed.

The `"Scanning is paused. Press to start again."` string is unchanged (it
already matches Requirement 6.7 verbatim), so all three existing assertions of
it keep passing with no edit.

Pointer-activation parity (6.4) and the pressed flash (6.5) are additive:
`SwitchArea` already calls the same handler (`onPress`/`engine.press()`) on
`pointerdown`/`click` — Requirement 6.4 is already true today, verified
by the existing `components.test.tsx` test ("one pointerdown is one press").
The flash is a CSS class (`is-pressed`) toggled for ~150 ms via a local
`useState`/timeout in `SwitchArea`, applied on both the press callback and the
engine's own `'activate'`/`resume` events it is already listening near —
additive markup, no existing assertion reads the absence of this class.

### Start screen and Home "how it works" line (Requirements 7, 9)

`App.tsx`'s `'start'` branch gains a second line of text ("who it's for") and
the fixed `"Communication aid prototype"` string; Home gains one `<p>` with
`HOW_IT_WORKS_LINE` from `ui-theme`. Both are additive JSX, so no existing
`getByText`/`toHaveTextContent` assertion is affected — they assert specific
strings are present, not that the DOM has no other text.

**Family Phone wording (user-approved override).** The shared line mentions
groups and words, which Family Phone does not have. Family Phone Home uses
`FAMILY_PHONE_HOW_IT_WORKS_LINE` from `ui-theme`: "A highlight moves by itself.
Press once when it reaches what you want." Its Start screen says "For older
people and anyone who finds small buttons hard." and "Communication aid
prototype". Requirement 9.2 records this.

### Scroll-into-view with motion preference (Requirement 4)

```ts
// apps/talk-board/src/App.tsx — extends the existing 'highlight' handler
if (e.type === 'highlight') {
  const tree = eng.getTree();
  if (!tree) return;
  const group = tree.groups.find((g) => g.id === e.targetId);
  const item = group ? null : tree.groups.flatMap((g) => g.items).find((i) => i.id === e.targetId);
  const el = group ? group.element : item?.element;
  if (el && typeof el.scrollIntoView === 'function') {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    el.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  }
}
```
Family Phone's `App.tsx` has no `'highlight'` listener today (it only listens
for `'resume'` and `'back'`); the same block is added as a new
`engine.onEvent` subscription, mirroring Talk Board's `attach()` shape. This
is additive: Family Phone's existing listener and its tests are untouched,
this is a new `useEffect` alongside it.

### Build_Step unification (Requirement 13)

```js
// scripts/lib/runBuildStep.mjs
import { spawnSync } from 'node:child_process';
/** Runs `npm run build --workspaces --if-present`. Returns { status, output }. */
export function runBuildStep({ cwd, npmPath = 'npm' } = {}) {
  const result = spawnSync(npmPath, ['run', 'build', '--workspaces', '--if-present'], {
    shell: process.platform === 'win32',
    cwd,
    encoding: 'utf8',
  });
  return {
    status: result.status ?? 1,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
    error: result.error,
  };
}
```
`journey-gate.mjs` replaces its inline `runNpm(['run', 'build', ...])` call
with `runBuildStep({ cwd: root })`, keeping its existing `stdio: 'inherit'`
console behaviour by also printing `output` when it still wants to (or simply
keeping the original `spawnSync(..., { stdio: 'inherit' })` path for the
*gate*, and using the capturing `runBuildStep` only where output must be
captured for the autopsy — see below). `ghost-user-check.mjs` calls
`runBuildStep({ cwd: root })` *before* its existing `spawnSync('npm', ['run',
'journeys'], ...)` call, exits non-zero with the build's captured output when
`status !== 0`, and otherwise proceeds exactly as it does today, so a
successful build is invisible to the rest of the script. Both scripts import
the same function from `scripts/lib/runBuildStep.mjs`; neither spawns `npm run
build` through any other code path, satisfying 13.1.

## Keeping old-label tests green (what changes, what doesn't, and why it isn't weaker)

| Old assertion | File(s) | New value | Why not weaker |
|---|---|---|---|
| `"Press SPACE to start"` | `talk-board/test/{components,screens,settingsUi,wording}.test.tsx`; `family-phone/test/app.test.tsx` | `"Press SPACE or tap here to start"` (Req 7.3) | Still an exact-string assertion (`toHaveTextContent`/`toContain`/`toContain`), now checking the full required copy instead of a substring of it. Updated in the same change as `SwitchArea`. |
| `"Tap here"` | `talk-board/test/{components,screens,settingsUi}.test.tsx`; `family-phone/test/{app,switchArea}.test.tsx`, `p04-switch-area.property.test.tsx` | `"Tap here or press SPACE"` (Req 6.2) when key is Space | Same exact-match style; the property test in `p04` iterates switch-key choices already (it currently asserts a constant `.switch-area` CSS rule, not the text — confirm no literal `"Tap here"` string assertion exists there beyond CSS; if any do, update to the key-aware label using the same `switchKeyName` mapping used in the component, so the property gains an assertion rather than losing one). |
| N/A (new) | `family-phone/test/app.test.tsx`, `switchArea.test.tsx` | add assertions for the Enter-key label `"Tap here or press ENTER"` | Net new coverage, nothing removed. |

Any test file in this table that is edited keeps the same number of
assertions or more, and every assertion stays an exact string/attribute check
— never relaxed to a substring, a snapshot, or removed. The PR implementing
this design must grep the four source strings above across `apps/*/test/**`
before editing, update every call site in the same commit as the component
change, and run `npm test` to confirm no stale string remains.

## Data models

```ts
// ui-theme: no runtime data model beyond CSS custom properties and the text
// constant above — this package has no app state.
```
```ts
// talk-board/src/data/phrases.ts — additive field only
interface PhraseGroup {
  id: string;
  label: string;
  icon: string;       // NEW — emoji or inline SVG markup string
  phrases: string[];
}
```
No other persisted shape (`settingsStore.ts` in either app, `sentenceStore.ts`,
`eventLog.ts`, journey JSON schema) changes.

## Error handling

- **Icon render failure**: `icon` is a plain string (emoji or a small inline
  SVG markup string rendered via a safe, fixed allow-list — never
  `dangerouslySetInnerHTML` from user input, since `PHRASE_GROUPS` is static
  app data, not user input). If a group has no `icon`, `ScanGroupView` renders
  the label with no icon span, so a missing icon degrades gracefully rather
  than crashing.
- **`matchMedia` unavailable** (already handled for `prefers-reduced-motion`
  in `a11y.ts`): the new `scrollIntoView` call sites use the same
  `window.matchMedia?.(...) ?? false` guard `a11y.ts`'s
  `prefersReducedMotion()` uses, so a test or old browser without
  `matchMedia` falls back to animated scrolling rather than throwing.
- **Preview server fails to start** (Requirement 11.11): `visual-check`
  wraps `serveDist` (the existing `packages/journeys/src/runner/serve.ts`
  helper is reused, not reimplemented) in a try/catch at the top of `run.ts`;
  on failure it prints the caught error's message and calls `process.exit(1)`
  before any browser is launched.
- **Build_Step failure inside Ghost_User_Check**: unchanged shape from today's
  script — on a non-zero `runBuildStep` status, the script writes a `{
  decision: 'block', reason }` JSON payload (reusing the existing block-reason
  format) with the build's captured output as the reason, and returns before
  reaching the `npm run journeys` call, so `STUB_LOG` (in the test harness)
  never receives a `'journeys'` line.
- **Contrast token regression**: the `ui-theme` token test (`tokens.contrast.test.ts`)
  fails loudly, by design, if a future edit lowers any token pair below its
  required ratio — this is the enforcement mechanism for Requirement 3.9.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Tiles meet the minimum size, radius, border and padding

For any rendered scan item on any screen of either app, the CSS rule applied
to it (`.scan-item` or its app-specific equivalent) specifies a minimum height
of at least 72px, a border radius of 16px, a border of at least 2px, and
padding of at least 16px on every side.

**Validates: Requirements 2.1, 2.2, 2.3**

### Property 2: Every phrase tile shows exactly its group's icon, marked decorative

For any phrase group in `PHRASE_GROUPS` and any phrase within it, rendering
that phrase's tile shows a leading icon equal to that group's `icon` value,
the icon element carries `aria-hidden="true"`, the icon is emoji text or
inline SVG markup (never an `<img>` or a `url(...)` reference to an external
file), and the tile's accessible name / `data-scan-id`-resolved label remains
exactly the phrase text with no icon characters mixed in.

**Validates: Requirements 2.4, 2.5**

### Property 3: Highlighted item and group meet their required contrast and shape cue in both colour modes

For any colour mode (light or dark) and any of the token pairs this feature
defines — item-highlight text on item-highlight fill, sentence-bar text on its
background, and the group-highlight outline against the surrounding
background — the computed WCAG contrast ratio is at least 7:1 for the text
pairs named in Requirements 3.6 and 8.6, and the group highlight is drawn with
both an outline and a background tint (never colour alone).

**Validates: Requirements 3.2, 3.3, 3.6, 3.7, 3.8, 8.6**

### Property 4: Scale emphasis follows the reduced-motion preference

For any highlighted scan item and any state of
`prefers-reduced-motion` (reduce or no-preference), the item is rendered with
`transform: scale(1.04)` when the preference is not `reduce`, and with no
scale transform when the preference is `reduce`.

**Validates: Requirements 3.4, 3.5**

### Property 5: Highlight moves scroll the target into view, respecting motion preference, and never scroll on a bare key press

For any sequence of `'highlight'` events produced while scanning (any mix of
group and item targets, on any screen of either app) and any state of
`prefers-reduced-motion`, each event calls `scrollIntoView` on the
highlighted element's own node with `block: 'nearest'` and with
`behavior: 'smooth'` when the preference is not `reduce` or
`behavior: 'auto'` when it is `reduce`; and for any switch-key press that
produces no `'highlight'` event, the page's own scroll position is unchanged.

**Validates: Requirements 4.1, 4.2, 4.4, 4.5**

### Property 6: The phrase grid's column count is a non-decreasing function of viewport width

For any two supported viewport widths where the second is greater than or
equal to the first, the number of columns the Phrase_Group_Grid's CSS resolves
to at the second width is greater than or equal to the number it resolves to
at the first width, and at the Narrow_Phone_Viewport and the Mobile_Viewport
the page's own overflow-x rule stays `hidden`.

**Validates: Requirements 5.4, 5.5, 7.8**

### Property 7: The switch bar is fixed, bottom-anchored, and labeled for the active switch key on every screen and dialog

For any screen or dialog of either app and any configured Switch_Key (Space or
Enter), the Switch_Bar renders fixed to the bottom of the viewport, shows
`"Tap here or press SPACE"` when the key is Space or `"Tap here or press
ENTER"` when the key is Enter, and — while scanning is paused by the user —
shows `"Scanning is paused. Press to start again."` instead; the
Start_Switch_Area shows `"Press SPACE or tap here to start"` or `"Press ENTER
or tap here to start"` to match.

**Validates: Requirements 6.1, 6.2, 6.3, 6.7, 7.3, 7.4**

### Property 8: Activating the switch bar by pointer always runs the same handler as a switch-key press, and shows a pressed flash either way

For any screen of either app, a pointer activation of the Switch_Bar invokes
exactly the same press handler a Switch_Key press invokes (never more than
once per activation), and both a Switch_Key press and a pointer activation
make the Switch_Bar show its pressed-flash state before it clears.

**Validates: Requirements 6.4, 6.5**

### Property 9: Content never sits under the switch bar

For any screen of either app, the bottom padding (or equivalent reserved
space) applied to the scrollable content area is greater than or equal to the
Switch_Bar's own minimum height.

**Validates: Requirements 6.6**

### Property 10: Appending a phrase always extends the sentence by exactly that phrase, and long sentences wrap without hiding words

For any sequence of previously chosen phrases and any next phrase chosen, the
Sentence_Bar's displayed text equals the previous displayed text with the new
phrase appended according to the existing join rule, and for any sentence
whose rendered width would exceed the Sentence_Bar's width, the applicable CSS
wraps the text onto additional lines rather than clipping or hiding any word.

**Validates: Requirements 8.3, 8.4**

### Property 11: No screen of either app ever shows a developer term or a prohibited claim

For any reachable screen, dialog, or state of either app — including the
Start_Screen, the How_It_Works_Line, and any icon's accessible name — the
visible and accessible text contains none of the banned developer terms
(`scan group`, `ScanItem`, `ScanRoot`, `invariant`, `autopsy`, `journey`, `AI`,
`robot`, and the existing `DEVELOPER_TERMS` list) and none of the banned
medical/legal/certification claim terms (the existing `CLAIM_TERMS` list).

**Validates: Requirements 7.7, 9.1, 9.2, 9.4**

### Property 12: Running the Ghost_User_Check always runs the Build_Step before any journey, and a failing Build_Step blocks every journey

For any build exit code and any journeys exit code the underlying commands
could return, and for any set of changed file paths, running the
Ghost_User_Check script that is in scope for at least one changed path records
the build step before it records any journey step (never the reverse, never
concurrently); when the build exit code is non-zero, the script exits non-zero
with the build's output in its reason and records no journey step at all; when
the build exit code is zero, the script runs the journeys step and its own
block/non-block decision matches the journeys exit code (zero: no block,
non-zero: block with the journeys output as the reason).

**Validates: Requirements 13.2, 13.3, 13.4, 13.5, 13.6, 13.8, 13.9**

## Testing Strategy

**Unit / example tests** (specific, non-generative; one or a handful of fixed
cases each):
- Token file defines the six named custom properties in both a light and a
  dark block (Requirements 1.1–1.4).
- System font stack present, no `@import url(http...)` or remote `url()` in
  any shipped CSS (Requirement 1.5, 10.5).
- Talk Board base size 28px, Family Phone base size 32px, line-height 1.3
  (Requirements 1.6–1.8).
- `package.json` workspaces includes `packages/ui-theme` and
  `packages/visual-check`; built `dist` for each app contains the theme rules
  inlined (Requirements 1.10, 1.11) — checked once per app after a real build.
- Talk Board Home DOM order is Sentence_Bar, Action_Row, then
  Phrase_Group_Grid (Requirement 5.2, 5.3).
- Start_Screen shows the app name as a heading, one "who it's for" line, and
  the literal text `"Communication aid prototype"` (Requirements 7.1, 7.2,
  7.6).
- Start_Switch_Area's configured height is at least 3× the tile minimum height
  (Requirement 7.5).
- Each `index.html` title contains the app's name; each app ships a distinct
  inline SVG favicon (Requirements 10.1–10.4).
- `test:visual` is defined at the root and excluded from `test` and the
  Commit_Gate's journeys (Requirement 11.1, 11.2); screenshots are written
  under a path listed in `.gitignore` (Requirement 11.10).
- Forcing the preview server to fail to start exits non-zero and prints the
  reason (Requirement 11.11).
- Final run report includes counts of tests passed, journeys passed, the
  measured contrast ratios, and each app's build size (Requirement 12.6).
- `journey-gate.mjs` and `ghost-user-check.mjs` both import
  `scripts/lib/runBuildStep.mjs` and neither spawns `npm run build` any other
  way (Requirement 13.1).

**Integration / e2e tests** (real browser, small fixed matrix, not
property-based — each run is comparatively expensive and exhaustive by
construction rather than sampled):
- `visual-check`'s Playwright run: for each of the 2 apps × 2 viewports
  (Mobile, Desktop), build, serve, and walk one full Scan_Cycle; after every
  step assert the highlighted item's bounding box is fully on-screen and clear
  of the Switch_Bar, and that the text/fill contrast at that step is at least
  7:1 (Requirements 11.3–11.9).

**Property-based tests** (≥100 iterations each, fast-check, referencing the
design properties above by number):
- Properties 1–11 run inside each app's existing Vitest + fast-check setup
  (`apps/*/test/properties/`, `packages/ui-theme/test/`), following the
  existing style of reading shipped CSS text and walking the real rendered
  screens via the existing `goTo`/`selectByScanning`/`showScreen` harnesses —
  no new test infrastructure beyond what `layout.test.tsx` and the Family
  Phone `p0*` files already use.
- Property 12 extends `scripts/test/ghostUserCheck.test.ts`'s existing
  `fc.property` harness (same `npm` shim technique, no browser) to also
  generate a build exit code, asserting the build/journeys ordering and the
  failure short-circuit.
